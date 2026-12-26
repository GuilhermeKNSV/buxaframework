import { MODULE_ID } from "../../data/module.mjs";
import { fightOf as fightIn } from "../../core/combat/fight.mjs";
import { createUseLimits } from "../../services/use-limits.mjs";

/**
 * When things can be used (owner 2026-12-22): wires the limits service to item use, forms and effects.
 * deps: { env, gateway, itemUse, progression, effects (the effect runtime), forms } → the limits service
 */
export function setupUseLimits({ env, gateway, itemUse, progression, effects = null, forms = null }) {
  const fightOf = (actor) => fightIn(env.game.combats, actor);
  const svc = createUseLimits({
    gateway, moduleId: MODULE_ID, fightOf,
    levelOf: (actor) => progression.playedLevel(actor),
    resource: (actor, id) => progression.state(actor).resources?.find((r) => r.id === id) ?? null,
    effectsOf: (actor) => (effects?.list?.(actor) ?? []).map(({ instance }) => ({ name: instance.name, effect: instance.effect })),
    isFormOn: (item) => forms?.isOn(item) === true
  });
  itemUse?.addUseGate?.((item, rules, o) => svc.gate(item, rules, o), { look: true });
  itemUse?.addAfterUse?.((item, rules) => svc.used(item, rules));
  forms?.onEnded?.((actor, item, rules) => svc.formEnded(actor, item, rules));
  effects?.setGuard?.({ blocked: svc.guarded, start: svc.guard });
  return svc;
}
