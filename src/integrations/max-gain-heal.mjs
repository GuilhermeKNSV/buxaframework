import { gainedMax } from "../core/progression/max-gain.mjs";

/**
 * Owner 2026-12-13 ("I have 10/20 and equip a helmet that gives 5 HP: 15/25 outside combat"): when a character's
 * resource max grows outside combat (an item worn or picked up, attribute points spent), its current value grows by
 * the same amount. In combat nothing changes. Only the client that made the change writes (pre hooks run there only).
 * Hooks: preCreateItem / preUpdateItem / preDeleteItem / preUpdateActor take the maxes before; the matching post hook
 * compares. deps: { env, progression, logger }
 */
export function installMaxGainHeal({ env, progression, logger }) {
  const before = new Map();
  const maxes = (actor) => Object.fromEntries((progression.state(actor)?.resources ?? []).map((r) => [r.id, r.max]));
  const target = (doc) => (doc?.documentName === "Actor" ? doc : doc?.parent?.documentName === "Actor" ? doc.parent : null);
  const inCombat = (actor) => (env.game.combats?.contents ?? []).some((c) => c.started && c.combatants.some((x) => x.actor?.id === actor.id));
  const take = (doc) => {
    const actor = target(doc);
    if (actor?.type !== "character") return;
    try { before.set(actor.uuid, maxes(actor)); } catch (error) { logger?.error?.("max before change could not be read", error); }
  };
  const settle = async (doc, userId) => {
    const actor = target(doc);
    if (!actor || userId !== env.game.user.id || !before.has(actor.uuid)) return;
    const was = before.get(actor.uuid);
    before.delete(actor.uuid);
    if (inCombat(actor)) return;
    for (const { id, delta } of gainedMax(was, maxes(actor))) {
      const now = progression.state(actor).resources.find((r) => r.id === id);
      if (!now) continue;
      try { await progression.editResource(actor, id, "value", Math.min(now.max, now.value + delta)); } catch (error) { logger?.error?.("filling a grown max failed", error); }
    }
  };
  for (const h of ["preCreateItem", "preUpdateItem", "preDeleteItem", "preUpdateActor"]) env.Hooks.on(h, (doc) => { take(doc); });
  for (const h of ["createItem", "deleteItem"]) env.Hooks.on(h, (doc, _o, userId) => { settle(doc, userId); });
  for (const h of ["updateItem", "updateActor"]) env.Hooks.on(h, (doc, _c, _o, userId) => { settle(doc, userId); });
}
