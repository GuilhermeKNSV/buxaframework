import { MODULE_ID } from "../data/module.mjs";
import { readItemRules } from "../core/items/rules.mjs";
import { turnTick, restRecharge } from "../core/items/uses.mjs";

/**
 * Recharges that happen by themselves (items R72; until now only stored):
 * - a dnd5e rest: items set to recharge on a short rest (any rest) or a long rest restore their amount.
 *   dnd5e fires `dnd5e.restCompleted` only on the resting client, which owns the actor, so it writes.
 * - combat turns: every N turns (the owner's own turns, or every turn) the item restores its amount.
 *   `combatTurnChange` fires on every client; only the active GM counts and writes.
 * Verified: dnd5e.mjs `Hooks.callAll("dnd5e.restCompleted", this, result, config)`, result.type "short"/"long";
 * client/documents/combat.mjs `Hooks.callAll("combatTurnChange", this, previous, current)`.
 *
 * deps: { env, gateway, logger }
 */
export function createRechargeAuto({ env, gateway, logger }) {
  const rulesOf = (item) => readItemRules(item._source?.flags?.[MODULE_ID]?.item);
  const usageOf = (item) => item._source?.flags?.[MODULE_ID]?.usage;

  async function write(item, usage, action) {
    const res = await gateway.updateFlag(item, "usage", () => usage, { expectedRev: usageOf(item)?.rev ?? 0, context: { action } });
    if (!res.ok) logger.debug(`recharge (${action}) skipped for ${item.name}: ${res.reason}`);
  }

  async function onRest(actor, result) {
    if (!actor?.isOwner) return;
    const type = result?.type ?? (result?.longRest ? "long" : "short");
    for (const item of actor.items.contents) {
      const rules = rulesOf(item);
      if (!rules?.uses) continue;
      const r = restRecharge(rules, usageOf(item), type);
      if (r) await write(item, r.usage, "item-recharge-rest");
    }
  }

  async function onTurn(combat, _previous, current) {
    if (!env.game.user.isActiveGM || !combat?.started) return;
    const now = combat.combatants.get(current?.combatantId)?.actor ?? null;
    const seen = new Set();
    for (const c of combat.combatants.contents) {
      const actor = c.actor;
      if (!actor || seen.has(actor.uuid)) continue;
      seen.add(actor.uuid);
      for (const item of actor.items.contents) {
        const rules = rulesOf(item);
        const turns = rules?.uses?.recharge?.turns;
        if (!turns) continue;
        if (turns.rule === "own" && actor !== now) continue;
        const t = turnTick(rules, usageOf(item));
        if (t) await write(item, t.usage, "item-recharge-turn");
      }
    }
  }

  function start() {
    env.Hooks.on("dnd5e.restCompleted", (actor, result) => { onRest(actor, result); });
    env.Hooks.on("combatTurnChange", (combat, previous, current) => { onTurn(combat, previous, current); });
  }

  return { start, onRest, onTurn };
}
