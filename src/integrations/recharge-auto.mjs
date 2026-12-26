import { MODULE_ID } from "../data/module.mjs";
import { readPlayedRules } from "../core/items/played.mjs";
import { turnTick, restRecharge, usedOf, chargeState, USAGE_VERSION } from "../core/items/uses.mjs";
import { eventDelta, moveCharges, amountNow, rowsFor, sharedKey } from "../core/items/charge-rules.mjs";
import { isEquippedSource } from "../core/equipment/equip-mark.mjs";

/**
 * Charges that move by themselves (items R72; owner 2026-12-24):
 * - a dnd5e rest: items set to recharge on a short rest (any rest), a long rest or a new day restore their amount.
 *   dnd5e fires `dnd5e.restCompleted` only on the resting client, which owns the actor, so it writes.
 * - combat turns: every N turns (the owner's own turns, or every turn) the item restores its amount.
 *   Turns come from the combat stream (combat-turns.mjs, active GM only, once per real turn; R38).
 * - gains and drains (core/items/charge-rules): the holder is hit, starts a turn, starts a fight, brings someone down
 *   on its turn (the GM's client writes), or uses another item (the user's client writes).
 * - items that share their charges follow each other (the client that changed one writes the rest).
 * An item that can be put on counts only while it is on.
 * Verified: dnd5e.mjs `Hooks.callAll("dnd5e.restCompleted", this, result, config)`, result.type "short"/"long",
 * result.newDay; client/documents/combat.mjs `Hooks.callAll("combatTurnChange", this, previous, current)`.
 *
 * deps: { env, gateway, logger, events, roll(formula) → { total }, rulesNow(item, rules), exhaust(item, rules, usage), random }
 */
export function createRechargeAuto({ env, gateway, logger, events, roll = async () => ({ total: 1 }), rulesNow = (_i, r) => r, exhaust = async () => null, random = Math.random }) {
  const flagsOf = (item) => item._source?.flags?.[MODULE_ID];
  const rulesOf = (item) => { const r = readPlayedRules(flagsOf(item)); return r?.uses ? rulesNow(item, r) : r; };
  const usageOf = (item) => flagsOf(item)?.usage;
  const itemsOf = (actor) => actor?.items?.contents ?? [...(actor?.items ?? [])];
  /** Put on, or not something that is put on at all. */
  const counts = (item, rules) => rules.equip?.enabled !== true || isEquippedSource(item._source);
  const here = () => (env.game.users?.activeGM ? env.game.user.isActiveGM === true : false);

  async function write(item, usage, action) {
    const res = await gateway.updateFlag(item, "usage", () => usage, { expectedRev: usageOf(item)?.rev ?? 0, context: { action } });
    if (!res.ok) logger.debug(`recharge (${action}) skipped for ${item.name}: ${res.reason}`);
  }

  async function onRest(actor, result) {
    if (!actor?.isOwner) return;
    const type = result?.type ?? (result?.longRest ? "long" : "short");
    for (const item of itemsOf(actor)) {
      const rules = rulesOf(item);
      if (!rules?.uses?.recharge?.rest || rules.uses.recharge.rest === "none") continue;
      const r = restRecharge(rules, usageOf(item), type, { newDay: result?.newDay === true, amount: await amountNow(rules.uses.recharge.restRestore, roll) });
      if (r) await write(item, r.usage, "item-recharge-rest");
    }
  }

  async function onTurn({ combat, start }) {
    if (!env.game.user.isActiveGM || !combat?.started) return;
    const now = combat.combatants.get(start)?.actor ?? null;
    const seen = new Set();
    for (const c of combat.combatants.contents) {
      const actor = c.actor;
      if (!actor || seen.has(actor.uuid)) continue;
      seen.add(actor.uuid);
      for (const item of itemsOf(actor)) {
        const rules = rulesOf(item);
        const turns = rules?.uses?.recharge?.turns;
        if (!turns) continue;
        if (turns.rule === "own" && actor !== now) continue;
        const t = turnTick(rules, usageOf(item), await amountNow(turns.restore, roll));
        if (t) await write(item, t.usage, "item-recharge-turn");
      }
    }
    if (now) await happened(now, ["turn"]);
  }

  /** Something happened to this actor: its items gain or lose charges. except: an item that does not count (the one used). */
  async function happened(actor, on, { except = null } = {}) {
    for (const item of itemsOf(actor)) {
      if (item.id === except) continue;
      try {
        const rules = rulesOf(item);
        if (!rules?.uses || (!rowsFor(rules, "gains", on).length && !rowsFor(rules, "drains", on).length) || !counts(item, rules)) continue;
        const step = await eventDelta(rules, on, { roll, random });
        if (!moveCharges(rules, usageOf(item), step).moved) continue;
        const was = chargeState(rules, usageOf(item)).remaining;
        const res = await gateway.updateFlag(item, "usage", (cur) => moveCharges(rules, cur, step).usage, { context: { action: "item-charges" } });
        if (res.ok && !res.cancelled && was > 0) await exhaust(item, rules, res.value);
      } catch (error) { logger.warn?.(`charges of ${item.name} could not follow what happened`, error); }
    }
  }

  // ── Items that share their charges ───────────────────────────────────────────────────────────────────────────
  async function share(item) {
    const rules = rulesOf(item);
    const key = sharedKey(rules);
    if (!key || !rules.uses) return;
    const used = usedOf(rules, usageOf(item));
    for (const other of itemsOf(item.parent)) {
      if (other.id === item.id) continue;
      const r = rulesOf(other);
      if (!r?.uses || sharedKey(r) !== key || usedOf(r, usageOf(other)) === Math.min(used, r.uses.max)) continue;
      await gateway.updateFlag(other, "usage", (cur) => ({ ...(cur ?? {}), schemaVersion: USAGE_VERSION, used: Math.min(used, r.uses.max) }), { context: { action: "charge-share" } });
    }
  }
  /** A new copy joins with what the others have left. */
  async function join(item) {
    const rules = rulesOf(item);
    const key = sharedKey(rules);
    if (!key || !rules.uses) return;
    const other = itemsOf(item.parent).find((i) => i.id !== item.id && sharedKey(rulesOf(i)) === key);
    if (other) await share(other);
  }

  function start() {
    const quiet = (what) => (e) => logger.warn?.(`${what} failed`, e);
    env.Hooks.on("dnd5e.restCompleted", (actor, result) => { onRest(actor, result).catch(quiet("rest recharge")); });
    events.on("combat:turn", (step) => { onTurn(step).catch(quiet("turn recharge")); });
    env.Hooks.on("updateCombat", (combat, change, options) => {
      if (!here() || !("round" in change) || change.round !== 1 || (options?.direction ?? 1) < 0 || begun.has(combat.id)) return;
      begun.add(combat.id);
      for (const actor of new Set(combat.combatants.contents.map((c) => c.actor).filter(Boolean))) happened(actor, ["fight"]).catch(quiet("fight charges"));
    });
    env.Hooks.on("deleteCombat", (combat) => begun.delete(combat.id));
    // dnd5e says who lost health, but not why: updateActor follows at once with the reason. A price paid is no hit.
    const lost = new Set();
    env.Hooks.on("dnd5e.damageActor", (actor) => { lost.add(actor); });
    env.Hooks.on("updateActor", (actor, _changes, options) => {
      if (!lost.delete(actor) || !here()) return;
      const down = (actor.system?.attributes?.hp?.value ?? 1) <= 0;
      if (options?.buxa?.action !== "item-price") happened(actor, ["hurt"]).catch(quiet("hit charges"));
      if (!down) return;
      const fight = env.game.combats?.find((c) => c.started && c.combatants.contents.some((m) => m.actor?.uuid === actor.uuid));
      const by = fight?.combatant?.actor;
      if (by && by.uuid !== actor.uuid) happened(by, ["kill"]).catch(quiet("kill charges"));
    });
    env.Hooks.on("updateItem", (item, change, options, userId) => {
      if (userId !== env.game.user.id || item.parent?.documentName !== "Actor" || options?.buxa?.action === "charge-share" || !change?.flags?.[MODULE_ID]?.usage) return;
      share(item).catch(quiet("shared charges"));
    });
    env.Hooks.on("createItem", (item, _o, userId) => {
      if (userId === env.game.user.id && item.parent?.documentName === "Actor") join(item).catch(quiet("shared charges"));
    });
  }
  const begun = new Set();

  return { start, onRest, onTurn, happened, share, join, used: (item, ctx) => (item.actor && ctx?.act?.kind !== "repeat" ? happened(item.actor, ["other"], { except: item.id }) : null) };
}
