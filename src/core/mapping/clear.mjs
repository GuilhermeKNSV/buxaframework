import { LOOKS } from "./parse.mjs";
import { readMapFlag } from "./build.mjs";

/** What "Clear" can take off a scene, in the order it is shown. */
export const CLEAR_KINDS = Object.freeze(["lights", "doors", "windows", "walls"]);

/** A wall as the owner sees it: anything with a door is a door; what stops walking but not sight is a window. */
export function wallKindOf(w) {
  if (w.door > 0) return "doors";
  return w.move > 0 && w.sight !== LOOKS.wall.sight ? "windows" : "walls";
}

/** levels: ids of one map, or null for the whole scene. Something on every level belongs to no single map. */
const on = (d, levels) => !levels || (d.levels ?? []).some((id) => levels.includes(id));
/** The closed edge of a smaller map is not a wall anybody drew. */
const wallsOf = (source, levels) => (source.walls ?? []).filter((w) => readMapFlag(w)?.kind !== "edge" && on(w, levels));

/** source: a scene's source data → { lights, doors, windows, walls } */
export function countClear(source, levels = null) {
  const n = { lights: (source.lights ?? []).filter((l) => on(l, levels)).length, doors: 0, windows: 0, walls: 0 };
  for (const w of wallsOf(source, levels)) n[wallKindOf(w)] += 1;
  return n;
}

/**
 * kinds: Set of CLEAR_KINDS · leave: "wall" turns doors and windows into plain wall, "gap" takes them out. With the walls
 * going too there is nothing to turn into.
 * → { lights: [ids], walls: [ids], update: [{ _id, ... }], back: { lights, walls, update } } (back: what Undo puts back)
 */
export function planClear(source, { kinds, levels = null, leave = "wall" }) {
  const lights = kinds.has("lights") ? (source.lights ?? []).filter((l) => on(l, levels)) : [];
  const hit = wallsOf(source, levels).filter((w) => kinds.has(wallKindOf(w)));
  const turn = leave === "wall" && !kinds.has("walls") ? hit : [];
  const gone = turn.length ? [] : hit;
  const { dir: _dir, ...plain } = LOOKS.wall;
  const was = (w) => ({ _id: w._id, ...Object.fromEntries(Object.keys(plain).map((k) => [k, w[k]])) });
  return {
    lights: lights.map((l) => l._id), walls: gone.map((w) => w._id), update: turn.map((w) => ({ _id: w._id, ...plain })),
    back: { lights, walls: gone, update: turn.map(was) }
  };
}
