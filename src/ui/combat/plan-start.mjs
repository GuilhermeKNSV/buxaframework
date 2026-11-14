import { notices } from "../base/notices.mjs";

/** Hook every combat pane listens to: a plan became a battle (they switch to Battle and show it). */
export const PLAN_STARTED = "buxaframework.planStarted";

/**
 * Start battle (board 52 B), the same from the pane's right-click and from the planner window: a new battle on the
 * scene you are looking at; the panes switch to Battle; then the planned group follows the pointer and one click
 * drops it in its formation. deps: { env, plans (services/plans), formation (group placement) } → start(planId)
 */
export function createPlanStart({ env, plans, formation }) {
  const L = (k) => env.game.i18n.localize(k);
  return async function start(planId) {
    const scene = env.canvas?.scene;
    if (!scene) return notices.warn(L("BUXA.Plan.Fail.no-scene"));
    const r = await plans.start(planId, scene, { names: env.game.combats.contents.map((c) => c.name), word: L("BUXA.Cp.Word") });
    if (!r.ok) {
      const k = `BUXA.Plan.Fail.${r.reason}`;
      return notices.warn(env.game.i18n.has(k) ? L(k) : L("BUXA.Plan.Fail.failed"));
    }
    env.Hooks.callAll(PLAN_STARTED, r.combat);
    if (r.unplaced) await formation.place(r.combat);
  };
}
