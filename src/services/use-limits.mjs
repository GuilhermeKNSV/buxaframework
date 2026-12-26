import { LIMIT_KINDS, limitsOf, limitBlock, readCooldowns, waitOf, startWait } from "../core/items/limits.mjs";
import { blockedByEffects, guardOf } from "../core/effects/extras.mjs";
import { isFormKind } from "../core/forms/forms.mjs";
import { plusOf } from "../core/options/plus.mjs";

/**
 * When things can be used, at play time (owner 2026-12-22): cooldowns, combat only, level, a resource share, and
 * effects that stop items or skills (a silence, a disarm). Cooldowns live on the actor as "ready at round N of that
 * fight": nothing ticks, stepping the fight back works, and a new fight starts fresh.
 * deps: { gateway, moduleId, fightOf(actor) → { id, round } | null, levelOf(actor) → n | null, resource(actor, id),
 *         effectsOf(actor) → [{ name, effect }], isFormOn(item) }
 */
export function createUseLimits({ gateway, moduleId, fightOf, levelOf, resource, effectsOf, isFormOn = () => false }) {
  const stateOf = (actor) => readCooldowns(actor?._source?.flags?.[moduleId]?.cooldowns);
  // Owner 2026-12-22: a skill can put its whole category on cooldown; the longest wait counts.
  const catKey = (id) => `cat:${id}`;
  const waitFor = (actor, item, rules) => Math.max(wait(actor, item?.id), ...(rules?.categories ?? []).map((c) => wait(actor, catKey(c))));
  const wait = (actor, key) => (actor ? waitOf(stateOf(actor), key, fightOf(actor)) : 0);

  /** For item use, before anything is paid. followUp: a roll offered by the one just made is part of the same use. */
  function gate(item, rules, { followUp = false } = {}) {
    const actor = item?.actor;
    const kind = rules?.kind ?? "item";
    if (!actor || followUp || !LIMIT_KINDS.includes(kind) || (isFormKind(kind) && isFormOn(item))) return null;
    const by = blockedByEffects(effectsOf(actor), { skill: kind !== "item", categories: rules.categories ?? [] });
    if (by) return { ok: false, reason: "effect-blocked", name: by };
    const why = limitBlock(rules, { fighting: Boolean(fightOf(actor)), level: levelOf(actor), resource: (id) => resource(actor, id), wait: waitFor(actor, item, rules) });
    return why ? { ok: false, ...why } : null;
  }

  async function start(actor, key, n) {
    const fight = actor ? fightOf(actor) : null;
    if (!fight || !(n > 0)) return { ok: true, changed: false };
    return gateway.updateFlag(actor, "cooldowns", (cur) => startWait(readCooldowns(cur), key, n, fight), { context: { action: "cooldown" } });
  }
  const templateKey = (uuid) => String(uuid ?? "").split(".").at(-1);

  return {
    gate, isOn: (item) => isFormKind(item?._source?.flags?.[moduleId]?.item?.kind) && isFormOn(item) === true, wait: (item, rules = null) => waitFor(item?.actor, item, rules),
    /** After a use (forms start theirs when they end). */
    async used(item, rules) {
      if (isFormKind(rules?.kind)) return null;
      const shared = plusOf(rules, "sharedcd", rules?.kind ?? "item");
      if (shared?.cat) await start(item?.actor, catKey(shared.cat), shared.turns);
      return start(item?.actor, item?.id, limitsOf(rules).cooldown);
    },
    formEnded: (actor, item, rules) => (item ? start(actor, item.id, limitsOf(rules).cooldown) : Promise.resolve(null)),
    /** Effects that can't land again for some turns after they end. */
    guarded: (actor, uuid) => Boolean(uuid) && wait(actor, templateKey(uuid)) > 0,
    guard: (actor, instance) => (instance?.template ? start(actor, templateKey(instance.template), guardOf(instance.effect)) : Promise.resolve(null))
  };
}
