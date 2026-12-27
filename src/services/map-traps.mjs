import { mayBeFloor, planRoofs } from "../core/mapping/roofs.mjs";
import { readMaps } from "../core/mapping/build.mjs";
import { after, hasTraps, isTrap, joinPlans, planFit, planTrapSet } from "../core/mapping/trapdoors.mjs";

/**
 * Keeps floors and trapdoors in step (core/mapping/trapdoors). GM only: it stores pictures and writes the scene.
 * deps: { env, pictures (map-pictures), edit (map-edit) }
 */
export function createMapTraps({ env, pictures, edit }) {
  const newId = () => env.foundry.utils.randomID();
  /** The plan with what its trapdoors need: the hole, the lid, the opening in the floor. */
  async function fitted(scene, plan) {
    const next = after(scene._source, plan.steps);
    return hasTraps(next) ? joinPlans(plan, await planFit(next, { cut: pictures, newId })) : plan;
  }
  // One at a time: two trapdoors opened together both change the same surface.
  let tail = Promise.resolve();
  const turn = (fn) => { const run = tail.then(fn); tail = run.catch(() => {}); return run; };
  /** After something else changed the scene (an import, a region deleted on Foundry's own sheet). */
  const refit = (scene) => turn(async () => {
    if (!hasTraps(scene._source)) return;
    const plan = await planFit(scene._source, { cut: pictures, newId });
    if (plan) await edit.run(scene, plan.steps);
  });
  const set = (scene, id, open) => turn(async () => {
    const d = scene.regions.get(id)?._source;
    if (!isTrap(d) || (d.flags.buxaframework.mapping.state === "open") === open) return false;
    await edit.run(scene, (await fitted(scene, planTrapSet(scene._source, id, { open }))).steps);
    return true;
  });

  /** A floor or roof made by hand with Foundry's own tiles becomes one Buxa knows, as soon as the last change is a moment ago. */
  const waiting = new Map();
  const roofs = (scene) => turn(async () => {
    const plan = await planRoofs(scene._source, { outlineOf: pictures.outlineOf, newId, rect: { x: scene.dimensions.sceneX, y: scene.dimensions.sceneY, width: scene.width, height: scene.height } });
    if (plan) await edit.run(scene, plan.steps);
    if (plan && hasTraps(scene._source)) { const fit = await planFit(scene._source, { cut: pictures, newId }); if (fit) await edit.run(scene, fit.steps); }
  });
  function watch() {
    const soon = (scene) => {
      if (!scene || !env.game.users.activeGM?.isSelf || !readMaps(scene._source).length) return;
      env.clearTimeout(waiting.get(scene.id));
      waiting.set(scene.id, env.setTimeout(() => { waiting.delete(scene.id); if (env.game.scenes.get(scene.id) === scene) roofs(scene).catch((e) => console.error("Buxa Mapping | a hand-made floor was not taken over", e)); }, 400));
    };
    for (const h of ["createTile", "updateTile", "deleteTile"]) env.Hooks.on(h, (t) => { if (mayBeFloor(t._source)) soon(t.parent); });
    env.Hooks.on("updateLevel", (l, changes) => { if (changes.background) soon(l.parent); });
  }
  return { fitted, refit, set, roofs, watch };
}
