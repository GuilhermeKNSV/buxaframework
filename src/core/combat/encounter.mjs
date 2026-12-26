/**
 * Encounters in the combat pane (M10-4; combat-death R2–R7, R30–R32; I4). Pure.
 * An encounter is a native Combat. NPCs added from the Actors list are combatants without a token until placed.
 */

/** "Combat N" with the smallest N not taken (R31). */
export function encounterName(names, word = "Combat") {
  const used = new Set(names.map((n) => { const m = new RegExp(`^${word} (\\d+)$`).exec(String(n ?? "")); return m ? Number(m[1]) : null; }));
  let n = 1;
  while (used.has(n)) n++;
  return `${word} ${n}`;
}

/**
 * May this actor join? (R3, I4) A player character once per combat; an NPC as often as wanted; a token once.
 * combatants: [{ actorId, tokenId }] · who: { actorId, isPC, tokenId? }
 */
export function canJoin(combatants, who) {
  if (who.tokenId && combatants.some((c) => c.tokenId === who.tokenId)) return "already";
  if (who.isPC && combatants.some((c) => c.actorId === who.actorId)) return "already";
  return null;
}

/** The name of another copy of a creature already in the fight: "Wolf", then "Wolf 2", "Wolf 3". */
export function copyName(name, taken) {
  if (!taken.includes(name)) return name;
  let n = 2;
  while (taken.includes(`${name} ${n}`)) n += 1;
  return `${name} ${n}`;
}

/** A number typed over another: "12" sets, "-7" and "+5" change it. → number | null */
export function readAmount(text, now) {
  const m = /^\s*([+\-−]?)\s*(\d{1,6})\s*$/.exec(String(text ?? ""));
  if (!m) return null;
  const n = Number(m[2]);
  return m[1] ? now + (m[1] === "+" ? n : -n) : n;
}

/** Why Start is not allowed yet, or null (R6, R30). */
export function startBlock({ count, unplaced, sameScene }) {
  if (count < 1) return "empty";
  if (unplaced > 0) return "unplaced";
  if (!sameScene) return "other-scene";
  return null;
}

/**
 * The initiative that puts one combatant at a new place without colliding with anyone (R7).
 * order: [{ id, initiative }] as shown (highest first) · id: the moved one · to: its new index.
 */
export function reorderValue(order, id, to) {
  const rest = order.filter((c) => c.id !== id);
  const i = Math.max(0, Math.min(rest.length, to));
  const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const above = num(rest[i - 1]?.initiative);
  const below = num(rest[i]?.initiative);
  if (above === null && below === null) return 10;
  if (above === null) return below + 1;
  if (below === null) return above - 1;
  if (above === below) return above;
  return Math.round(((above + below) / 2) * 1000) / 1000;
}

/**
 * The initiative updates for a drag reorder (R7): one value when it fits between its neighbours, otherwise the
 * whole order renumbered (highest first), so two combatants never share a value. → [{ id, initiative }]
 */
export function reorderUpdates(order, id, to) {
  const value = reorderValue(order, id, to);
  const others = order.filter((c) => c.id !== id).map((c) => c.initiative);
  if (!others.includes(value)) return [{ id, initiative: value }];
  const rest = order.filter((c) => c.id !== id);
  rest.splice(Math.max(0, Math.min(rest.length, to)), 0, order.find((c) => c.id === id));
  return rest.map((c, i) => ({ id: c.id, initiative: rest.length - i })).filter((u, i) => rest[i].initiative !== u.initiative);
}

/**
 * Where a token of w × h grid cells lands for a point: snapped to the grid, inside the scene, on no other token (R4).
 * point: canvas px · grid: { size } · rect: scene rect · taken: [{ x, y, w, h }] in px → { x, y } | null
 */
export function placementSpot(point, { w = 1, h = 1 }, grid, rect, taken = []) {
  const s = grid.size;
  const x = Math.floor(point.x / s - (w - 1) / 2) * s;
  const y = Math.floor(point.y / s - (h - 1) / 2) * s;
  const W = w * s;
  const H = h * s;
  if (x < rect.x || y < rect.y || x + W > rect.x + rect.width || y + H > rect.y + rect.height) return null;
  const hit = taken.some((t) => x < t.x + t.w && x + W > t.x && y < t.y + t.h && y + H > t.y);
  return hit ? null : { x, y };
}
