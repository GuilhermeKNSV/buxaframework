import { planEquip, planAutoEquip } from "../../core/equipment/plans.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";

/**
 * Equipment behaviour on the Inventory tab (M5; spec equipment R4-R11, R38; design m5/Sheet, m5/Actions).
 * Drag onto a slot (green / red from the same plan the drop runs), double-click to equip or take off, the menu
 * entries, the loadout buttons, equipment tabs. Every action reports its result (items R100).
 * deps: { inventory, equipment, env, notices }
 */
export function createEquipmentTab({ inventory, equipment, env, notices }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const worn = (actor, id) => Boolean(inventory.context(actor).placements.equip?.[id]);
  const nameOf = (actor, id) => actor.items.get(id)?.name ?? "";

  /** A refused equipment action, in words (R10: names the items in the way). */
  function refuse(res, name = "") {
    if (!res?.reason) return;
    const key = `BUXA.Equip.Refuse.${res.reason}`;
    notices.warn(env.game.i18n.has?.(key) === false ? L("BUXA.Equip.Refuse.write-failed") : F(key, { name: res.blocker ?? name, names: (res.blockers ?? []).join(", "), need: res.need ?? "" }));
  }

  /** A finished equip action as a corner toast (owner 2026-11-09): picture, name in its rarity colour. */
  function done(actor, id, key, extra = {}) {
    const m = inventory.itemsOf(actor).find((i) => i.id === id);
    notices.toast({ text: F(key, { ...extra, item: "{name}" }), name: m?.name ?? "", color: rarityColorVar(m?.rarity ?? "common"), img: m?.img ?? "" });
  }

  /** What dropping `id` on this slot would do: the same plan the drop runs (green / red while dragging). */
  function slotAt(sheet, id, under) {
    const el = under.closest?.("[data-eq-slot]");
    if (!el || !equipment || !sheet.actor.isOwner) return null;
    // A slot in another window counts only if it is this character's (pop-out inventory ↔ its sheet).
    if (!sheet.element.contains(el)) {
      const appEl = el.closest(".application");
      if (env.foundry.applications.instances.get(appEl?.id)?.actor !== sheet.actor) return null;
    }
    const slot = el.dataset.eqSlot;
    const pos = Number(el.dataset.eqPos) || 0;
    const ctx = inventory.context(sheet.actor);
    const here = ctx.placements.equip?.[id];
    if (here?.slot === slot && here.pos === pos) return { key: `slot:${slot}`, slot: { el, id: slot, pos }, verdict: { ok: false, same: true, reason: "same" } };
    const plan = planEquip(ctx, id, { slot, pos });
    return { key: `slot:${slot}`, slot: { el, id: slot, pos }, verdict: plan.ok ? { ok: true } : { ok: false, reason: plan.reason } };
  }

  async function equipTo(sheet, id, slot, pos) {
    const actor = sheet.actor;
    const res = await equipment.equip(actor, id, slot, pos);
    if (!res.ok) { refuse(res, nameOf(actor, id)); return false; }
    if (res.displaced) done(actor, id, "BUXA.Equip.Done.swapped", { other: nameOf(actor, res.displaced) });
    else done(actor, id, "BUXA.Equip.Done.equipped");
    return true;
  }

  /** Double-click (owner decision 2026-11-09): equip into a free fitting slot, or take off. Not equippable: open it. */
  async function toggleEquip(sheet, id) {
    const actor = sheet.actor;
    const model = inventory.itemsOf(actor).find((i) => i.id === id);
    if (!equipment || !actor.isOwner || (!model?.equip && !worn(actor, id))) return actor.items.get(id)?.sheet?.render({ force: true });
    if (worn(actor, id)) {
      const res = await equipment.unequip(actor, id);
      if (res.ok) done(actor, id, "BUXA.Equip.Done.unequipped"); else refuse(res, model.name);
      return;
    }
    const res = await equipment.autoEquip(actor, id);
    if (!res.ok) return refuse(res, model.name);
    const active = equipment.state(actor).slots.get(res.slot)?.active ?? 0;
    const inOther = res.pos !== undefined && res.pos !== active;
    if (inOther) done(actor, id, "BUXA.Equip.Done.otherSet", { set: res.pos + 1 }); else done(actor, id, "BUXA.Equip.Done.equipped");
  }

  async function cycle(sheet, slot, pos) {
    const res = await equipment.cycle(sheet.actor, slot, pos);
    if (!res.ok) refuse(res);
  }


  async function unequipTo(sheet, id, target) {
    const res = await equipment.unequip(sheet.actor, id, target);
    if (!res.ok) refuse(res, nameOf(sheet.actor, id)); else done(sheet.actor, id, "BUXA.Equip.Done.unequipped");
    return res.ok;
  }

  /** Right-click menu entry: Equip (with the slot it would go to, or greyed with why) or Take off. */
  function menuEntry(actor, id, model) {
    if (!actor.isOwner || !(model.equip || worn(actor, id))) return null;
    if (worn(actor, id)) return { key: "unequip", label: L("BUXA.Equip.Menu.TakeOff"), detail: L("BUXA.Equip.Menu.TakeOffDetail") };
    const ctx = inventory.context(actor);
    const plan = planAutoEquip(ctx, id);
    if (plan.ok) return { key: "equip", label: L("BUXA.Equip.Menu.Equip"), detail: F("BUXA.Equip.Menu.EquipDetail", { slot: ctx.layout.slots.find((s) => s.id === plan.slot)?.label ?? "" }) };
    return { key: "equip", label: L("BUXA.Equip.Menu.Equip"), detail: F(`BUXA.Equip.Refuse.${plan.reason}`, { need: plan.need ?? "", name: model.name, names: "" }), disabled: true };
  }

  /** Panel buttons: loadout positions, equipment tabs. */
  function wire(sheet) {
    sheet.bxfScope.listen(sheet.element, "click", (e) => {
      const b = e.target.closest?.("[data-eq-action]");
      if (!b || !sheet.element.contains(b)) return;
      if (b.dataset.eqAction === "pos" && sheet.actor.isOwner) cycle(sheet, b.dataset.slot, Number(b.dataset.pos));
      if (b.dataset.eqAction === "tab") { sheet.bxfEqTab = b.dataset.tab; sheet.render(); }
    });
  }

  return { worn, slotAt, equipTo, unequipTo, toggleEquip, cycle, menuEntry, wire };
}
