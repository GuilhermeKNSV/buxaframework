import { readMapFlag } from "../core/mapping/build.mjs";

/**
 * While the editor is open, only the floor being edited is at full strength: floors below are darkened (not see-through, so a
 * cellar never shines through the ground), those above are out of the way (plan decision 9). Local to this client: it changes
 * how the drawn picture looks and saves nothing.
 */
const BELOW = 0.45;
export function createMapGhost({ env }) {
  let on = false;
  const apply = (tile, flags) => {
    // Only what Foundry has just set again itself needs changing again.
    if (!on || !tile.mesh || !(flags?.refreshState || flags?.refreshMesh)) return;
    const f = readMapFlag(tile.document._source), here = env.canvas.level;
    if ((f?.kind !== "picture" && f?.kind !== "lid") || !here || f.levelId === here.id) return;
    const of = tile.document.parent.levels.get(f.levelId);
    if (of && of.elevation.bottom < here.elevation.bottom) tile.mesh.tint = env.foundry.utils.Color.multiplyScalar(tile.document.texture.tint ?? 0xffffff, BELOW);
    else tile.mesh.alpha = 0;
  };
  env.Hooks.on("refreshTile", apply);
  const refresh = () => { for (const t of env.canvas?.tiles?.placeables ?? []) t.renderFlags.set({ refreshState: true, refreshMesh: true }); };
  // The buttons of doors and trapdoors would lie under the editor's own marks.
  const buttons = () => { const doors = env.canvas?.controls?.doors; if (doors) doors.renderable = !on; };
  return { set(v) { on = v; refresh(); buttons(); } };
}
