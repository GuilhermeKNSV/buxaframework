/**
 * Can a token see a ground item past the walls? (owner 2026-12-22: loot behind a wall was drawn and could be picked up.)
 * Pure: the GM checks a player's pickup with it on any scene, even one the GM is not looking at. The player's own
 * screen uses Foundry's vision (fog of war, darkness, range); this is the part the GM can verify: the walls.
 *
 * walls: [{ c: [x0, y0, x1, y1], sight, door, ds, dir }] (a wall document's own fields)
 */
const NONE = 0;
const OPEN = 1;
const LEFT = 1;
const RIGHT = 2;
const orient = (a, b, p) => (a.y - p.y) * (b.x - p.x) - (a.x - p.x) * (b.y - p.y);

/** Does this wall stop sight seen from `from`? Open doors, see-through walls and one-way walls from behind do not. */
export function blocksSight(wall, from) {
  if (!Array.isArray(wall?.c) || (wall.sight ?? 20) === NONE) return false;
  if (wall.door && wall.ds === OPEN) return false;
  if (wall.dir) {
    const side = orient({ x: wall.c[0], y: wall.c[1] }, { x: wall.c[2], y: wall.c[3] }, from);
    if (side === 0 || (side < 0 ? LEFT : RIGHT) === wall.dir) return false;
  }
  return true;
}

function crosses(p, q, [x0, y0, x1, y1]) {
  const a = { x: x0, y: y0 };
  const b = { x: x1, y: y1 };
  return orient(p, q, a) * orient(p, q, b) < 0 && orient(a, b, p) * orient(a, b, q) < 0;
}

/** The item's middle and four points inside its square: one clear line is enough. */
export function itemPoints(rec) {
  const s = rec.size ?? 0;
  const at = (fx, fy) => ({ x: rec.x + s * fx, y: rec.y + s * fy });
  return [at(0.5, 0.5), at(0.25, 0.25), at(0.75, 0.25), at(0.25, 0.75), at(0.75, 0.75)];
}

export function seesPast(from, rec, walls) {
  const stop = walls.filter((w) => blocksSight(w, from));
  return !stop.length || itemPoints(rec).some((p) => !stop.some((w) => crosses(from, p, w.c)));
}

/** The walls of a scene document that count for this token (its floor only). null when the scene has no token vision. */
export function sightWalls(scene, token = null) {
  if (!scene?.tokenVision) return null;
  return [...(scene.walls ?? [])].filter((w) => !token?.level || w.includedInLevel?.(token.level) !== false).map((w) => w._source ?? w);
}
