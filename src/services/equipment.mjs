import { readPlacements } from "../core/inventory/board.mjs";
import { planEquip, planUnequip, planCycle, planSwitchAll, planAutoEquip, planPushOut } from "../core/equipment/plans.mjs";
import { equippedDrift } from "../core/equipment/state.mjs";
import { equipUpdate } from "../core/equipment/equip-mark.mjs";
import { runTransaction } from "./transactions.mjs";

/**
 * Equipment on actors (spec equipment R4-R11, R28, R38; invariants I4-I7, I11, I12; design m5).
 * Every change is one transaction: the placements flag (revisioned, shared with the grid, so an item is never in
 * two places) and the items' native `system.equipped`, which always ends equal to the effective state (R7, I11).
 * If any step fails, the earlier ones are undone. One retry when the placements changed meanwhile (stale rev).
 *
 * deps: { gateway, inventory, journal?, events?, logger }
 */
export function createEquipment({ gateway, inventory, journal, events, logger }) {
  // A cursed item stays where it is until something lifts it (services/item-live). Rules that push it out still can.
  let keep = null;
  async function commit(actor, plan, action) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const rev = inventory.revOf(actor);
      const current = readPlacements(inventory.flagOf(actor));
      const res = plan(inventory.context(actor, current));
      if (!res.ok) return res;
      if (res.placements === current && !res.sync.length) return res;
      if (keep && action !== "equip-pushout" && res.sync.some((s) => !s.equipped && actor.items.get(s.id) && keep(actor.items.get(s.id)))) return { ok: false, reason: "cursed" };
      const ids = new Set(inventory.itemsOf(actor).map((i) => i.id));
      const only = (m) => Object.fromEntries(Object.entries(m ?? {}).filter(([id]) => ids.has(id)));
      // An item put in a slot leaves its bag (M6): one place at a time.
      const bags = Object.fromEntries(Object.entries(only(res.placements.bags)).filter(([id]) => !res.placements.equip?.[id]));
      const next = { ...res.placements, cells: only(res.placements.cells), slots: only(res.placements.slots), equip: only(res.placements.equip), bags };
      let stale = false;
      const steps = [
        {
          name: "placements",
          run: async () => {
            const w = await gateway.updateFlag(actor, "inventory", () => next, { expectedRev: rev, context: { action } });
            // A write a preUpdate hook cancelled saved nothing: a failure like any other (the rest rolls back).
            if (!w.ok || w.cancelled) { stale = w.reason === "stale"; throw new Error(`placements ${w.reason ?? "cancelled"}`); }
          },
          undo: async () => {
            const w = await gateway.updateFlag(actor, "inventory", () => current, { context: { action: `${action}-undo` } });
            if (!w.ok || w.cancelled) throw new Error("placements undo failed");
          }
        },
        // An item deleted meanwhile has nothing to mark: its step is skipped, not a reason to undo the equip.
        ...res.sync.map((s) => ({
          name: `equipped ${s.id}`,
          run: async () => {
            const item = actor.items.get(s.id);
            if (!item) return;
            const w = await gateway.update(item, equipUpdate(s.equipped), { context: { action } });
            if (!w.ok || w.cancelled) throw new Error(`equipped ${s.id} failed`);
          },
          undo: async () => {
            const item = actor.items.get(s.id);
            if (!item) return;
            const w = await gateway.update(item, equipUpdate(!s.equipped), { context: { action: `${action}-undo` } });
            if (!w.ok || w.cancelled) throw new Error(`equipped ${s.id} undo failed`);
          }
        }))
      ];
      const tx = await runTransaction(action, steps, { journal, logger });
      if (tx.ok) {
        events?.emit?.("inventory:changed", { actor, action });
        return res;
      }
      if (!stale) return { ok: false, reason: "write-failed" };
    }
    return { ok: false, reason: "busy" };
  }

  // Owner 2026-11-27: on a shared actor (the party) every equipment change runs on the GM, one at a time (see inventory).
  const ops = {
    equip: (actor, itemId, slot, pos = null) => commit(actor, (ctx) => planEquip(ctx, itemId, { slot, pos }), "equip"),
    autoEquip: (actor, itemId) => commit(actor, (ctx) => planAutoEquip(ctx, itemId), "equip-auto"),
    unequip: (actor, itemId, target = null) => commit(actor, (ctx) => planUnequip(ctx, itemId, target), "unequip"),
    cycle: (actor, slot, pos) => commit(actor, (ctx) => planCycle(ctx, slot, pos), "equip-cycle"),
    switchAll: (actor) => commit(actor, (ctx) => planSwitchAll(ctx), "equip-cycle-all"),
    pushOut: (actor) => commit(actor, (ctx) => planPushOut(ctx), "equip-pushout")
  };
  inventory.onShared?.("equipment.run", (actor, p) => (ops[p.kind] ? ops[p.kind](actor, ...(p.args ?? [])) : { ok: false, reason: "unknown" }));
  const run = (kind) => (actor, ...args) => (inventory.routed ? inventory.routed("equipment.run", actor, { kind, args }, () => ops[kind](actor, ...args)) : ops[kind](actor, ...args));

  return {
    setKeep: (fn) => { keep = fn; },
    state: (actor) => inventory.equipment(actor),
    /** Drop onto a slot position (drag): swaps with the occupant (R6). */
    equip: run("equip"),
    /** Double-click / menu: first free fitting position, the slot's active position first (R8). */
    autoEquip: run("autoEquip"),
    /** Back to the grid (at a dropped cell, or the nearest free spot). */
    unequip: run("unequip"),
    /** Switch one slot's loadout position (R5, R35). */
    cycle: run("cycle"),
    /** The swap key: every loadout slot to its next position. */
    switchAll: run("switchAll"),
    /** Items that no longer qualify go back to the grid (R38); run by the owner's client after level/rule changes. */
    pushOut: run("pushOut"),
    /** Native equipped flags that disagree with the equipment state (startup check, I11). Pure read. */
    drift: (actor) => equippedDrift(inventory.itemsOf(actor), inventory.equipment(actor)),
    /**
     * Owner 2026-12-05: items in a Buxa slot whose type has no native equipped field (dnd5e Loot) never got marked, so
     * they gave nothing. Those get Buxa's mark (it only mirrors the slots); other drift is left to report. → count left
     */
    repairMarks: (actor) => {
      let left = 0;
      for (const d of equippedDrift(inventory.itemsOf(actor), inventory.equipment(actor))) {
        const item = actor.items.get(d.id);
        if (!item || "equipped" in (item._source?.system ?? {})) { left += 1; continue; }
        logger?.info?.(`equipment: marking ${item.name} on ${actor.name} as ${d.equipped ? "equipped" : "not equipped"}`);
        Promise.resolve(gateway.update(item, equipUpdate(d.equipped), { context: { action: "equip-mark" } })).catch((e) => logger?.error?.("equip mark failed", e));
      }
      return left;
    }
  };
}
