import { countClear, planClear } from "../core/mapping/clear.mjs";
import { readMaps } from "../core/mapping/build.mjs";

/**
 * Takes lights, doors, windows or walls off scenes, all of one scene in one write, and puts them back (GM only).
 * deps: { env }
 */
export function createMapClear({ env }) {
  const copy = (x) => env.foundry.utils.deepClone(x);
  const levelsOf = (scene, mapId) => (mapId ? readMaps(scene._source).find((m) => m.id === mapId)?.levels ?? [] : null);

  /** mapId only means something with one scene. */
  function count(scenes, mapId = null) {
    const sum = { lights: 0, doors: 0, windows: 0, walls: 0 };
    for (const s of scenes) for (const [k, n] of Object.entries(countClear(s._source, levelsOf(s, mapId)))) sum[k] += n;
    return sum;
  }

  /** → { ok, undo } · undo() → true when everything is back */
  async function clear(scenes, { kinds, mapId = null, leave = "wall" }) {
    if (!env.game.user?.isGM) return { ok: false, undo: null };
    const done = [];
    const undo = async () => {
      for (const { scene, back } of done.splice(0)) {
        if (!env.game.scenes.has(scene.id)) continue;
        const ops = [];
        const missing = (name, list) => list.filter((d) => !scene[name].has(d._id));
        const lights = missing("lights", back.lights), walls = missing("walls", back.walls), update = back.update.filter((w) => scene.walls.has(w._id));
        if (lights.length) ops.push({ action: "create", documentName: "AmbientLight", parent: scene, data: lights, keepId: true });
        if (walls.length) ops.push({ action: "create", documentName: "Wall", parent: scene, data: walls, keepId: true });
        if (update.length) ops.push({ action: "update", documentName: "Wall", parent: scene, updates: update });
        if (ops.length) await env.foundry.documents.modifyBatch(ops);
      }
      return true;
    };
    try {
      for (const scene of scenes) {
        const p = planClear(scene._source, { kinds, levels: levelsOf(scene, mapId), leave });
        const back = copy(p.back);
        const ops = [];
        if (p.lights.length) ops.push({ action: "delete", documentName: "AmbientLight", parent: scene, ids: p.lights });
        if (p.walls.length) ops.push({ action: "delete", documentName: "Wall", parent: scene, ids: p.walls });
        if (p.update.length) ops.push({ action: "update", documentName: "Wall", parent: scene, updates: p.update });
        if (!ops.length) continue;
        await env.foundry.documents.modifyBatch(ops);
        done.push({ scene, back });
      }
      return { ok: true, undo };
    } catch (error) {
      console.error("Buxa | clearing a map failed", error);
      return { ok: false, undo: done.length ? undo : null };
    }
  }

  return { count, clear, maps: (scene) => readMaps(scene._source) };
}
