import { readPlans, applyPlans, battleUnits, copyName } from "../core/combat/plans.mjs";

/**
 * Encounter plans (board 52 B, owner 2026-11-14): read and change the world's plans (GM), and Start battle.
 * Start battle makes a native Combat on the scene with every unit of the plan:
 * - a character of the party with a token on the scene joins with it; without one it joins without a token;
 * - an NPC copy uses a token of that actor already on the scene (not yet used); the rest join "not placed", each with
 *   its place in the formation (combatant flag `formation` { dx, dy } in grid squares) and whether to show it once
 *   placed (`reveal`), for the group placement on the map.
 * deps: { registry, encounter (services/encounter), isGM(), partyIds() → [actorId], actorOf(id), tokensOf(scene, actorId) → [TokenDocument] }
 */
export function createPlans({ registry, encounter, isGM, partyIds, actorOf, tokensOf }) {
  const read = () => readPlans(registry.get("encounterPlans"));

  async function act(action) {
    if (!isGM()) return { ok: false, reason: "not-allowed" };
    const r = applyPlans(registry.get("encounterPlans"), action);
    if (!r.ok) return r;
    const w = await registry.set("encounterPlans", r.plans);
    return w?.ok === false ? { ok: false, reason: "failed" } : { ok: true, plans: r.plans };
  }

  /** → { ok, combat, unplaced } | { ok: false, reason } */
  async function start(planId, scene, { names = [], word = "Combat" } = {}) {
    if (!isGM()) return { ok: false, reason: "not-allowed" };
    if (!scene) return { ok: false, reason: "no-scene" };
    const plan = read().plans.find((p) => p.id === planId);
    if (!plan) return { ok: false, reason: "missing" };
    const units = battleUnits(plan, partyIds());
    if (!units.length) return { ok: false, reason: "empty" };
    const used = new Set();
    const data = [];
    for (const u of units) {
      const actor = actorOf(u.actorId);
      if (!actor) continue;
      const free = tokensOf(scene, u.actorId).find((t) => !used.has(t.id));
      if (free) {
        used.add(free.id);
        data.push({ actorId: actor.id, tokenId: free.id, sceneId: scene.id, hidden: free.hidden, ...(u.of > 1 ? { name: copyName(actor.name, u.copy, u.of) } : {}) });
      } else if (u.party) data.push({ actorId: actor.id, hidden: false });
      else data.push({ actorId: actor.id, name: copyName(actor.name, u.copy, u.of), hidden: u.hidden, flags: { buxaframework: { formation: { dx: u.dx, dy: u.dy }, reveal: !u.hidden } } });
    }
    if (!data.length) return { ok: false, reason: "empty" };
    const combat = await encounter.create(scene, names, word, plan.name);
    if (!combat) return { ok: false, reason: "failed" };
    try {
      await combat.createEmbeddedDocuments("Combatant", data);
    } catch (error) {
      // Nothing half made: the new encounter goes again.
      await combat.delete().catch(() => {});
      return { ok: false, reason: "failed", error };
    }
    return { ok: true, combat, unplaced: data.filter((d) => !d.tokenId && d.flags).length };
  }

  return { read, act, start };
}
