/**
 * City places on a map (docs/CITY_PLAN.md, step 6). Pure.
 * A place is a zone of kind `place`; its flag holds { city: actor uuid, group: group id, range }. The link is by id, so renaming
 * a city or a group never breaks a map, and one group may have any number of outlines.
 * range: how far a token sees the outline while Alt is held, in the scene's units; 0 = the world's distance (setting `placeRange`).
 * A scene's own city is the scene flag `city` { schemaVersion, uuid, open }.
 */
export const RANGE_DEFAULT = 100;
export const RANGE_MAX = 5000;
const text = (v) => (typeof v === "string" ? v.slice(0, 200) : "");
const feet = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n > 0 ? Math.min(RANGE_MAX, n) : 0; };

export const readPlace = (raw) => ({ city: text(raw?.city), group: text(raw?.group), range: feet(raw?.range) });
export const readRange = (raw) => feet(raw) || RANGE_DEFAULT;
export const rangeOf = (place, all) => place.range || readRange(all);

export const CITY_LINK_VERSION = 1;
export function readSceneCity(flag) {
  return flag?.schemaVersion === CITY_LINK_VERSION && text(flag.uuid) ? { uuid: text(flag.uuid), open: flag.open !== false } : null;
}
export const sceneCityFlag = (uuid, open = true) => ({ schemaVersion: CITY_LINK_VERSION, uuid, open });

/** polygons: [[x, y, x, y, …]], holes among them. Inside by the even-odd rule, like the drawn outline. */
export function insideShape({ x, y }, polygons) {
  let inside = false;
  for (const p of polygons) {
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      if (p[i + 1] > y !== p[j + 1] > y && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) inside = !inside;
    }
  }
  return inside;
}

/** How far a point is from a shape's nearest edge; 0 inside it. */
export function gapTo(at, polygons) {
  if (insideShape(at, polygons)) return 0;
  let best = Infinity;
  for (const p of polygons) {
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      const dx = p[i] - p[j], dy = p[i + 1] - p[j + 1];
      const t = Math.max(0, Math.min(1, ((at.x - p[j]) * dx + (at.y - p[j + 1]) * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(at.x - p[j] - dx * t, at.y - p[j + 1] - dy * t));
    }
  }
  return best;
}

/** Outer shapes with the holes that belong to each: a shape inside an odd number of others is a hole. → [{ outer, holes }] */
export function solidsOf(polygons) {
  const inside = (p, q) => p !== q && insideShape({ x: (p[0] + p[2] + p[4]) / 3, y: (p[1] + p[3] + p[5]) / 3 }, [q]) && insideShape({ x: p[0] + (p[2] - p[0]) * 0.01, y: p[1] + (p[3] - p[1]) * 0.01 }, [q]);
  const depth = polygons.map((p) => polygons.filter((q) => inside(p, q)).length);
  const out = polygons.map((outer, i) => ({ outer, holes: [], depth: depth[i] })).filter((s) => s.depth % 2 === 0);
  polygons.forEach((p, i) => { if (depth[i] % 2) out.find((s) => s.depth === depth[i] - 1 && inside(p, s.outer))?.holes.push(p); });
  return out.map(({ outer, holes }) => ({ outer, holes }));
}

/** An outline as dashes, running on round its corners. → [[x0, y0, x1, y1]] */
export function dashesOf(polygons, on, off) {
  const out = [], turn = on + off;
  if (!(on > 0) || !(off > 0)) return out;
  for (const p of polygons) {
    let gone = 0;
    for (let i = 0; i < p.length; i += 2) {
      const x = p[i], y = p[i + 1], j = (i + 2) % p.length, dx = p[j] - x, dy = p[j + 1] - y, len = Math.hypot(dx, dy);
      for (let at = -(gone % turn); at < len; at += turn) {
        const a = Math.max(0, at) / len, b = Math.min(len, at + on) / len;
        if (b > a) out.push([x + dx * a, y + dy * a, x + dx * b, y + dy * b]);
      }
      gone += len;
    }
  }
  return out;
}

/** Where a shape's name sits: the middle of its top edge. */
export function topOf(polygons) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity;
  for (const p of polygons) for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); }
  return { x: (x0 + x1) / 2, y: y0 };
}

/** A few points of a shape (its corners and its middle), to ask whether anyone has seen it. */
export function samplesOf(polygons, most = 12) {
  const all = polygons.flatMap((p) => { const out = []; for (let i = 0; i < p.length; i += 2) out.push({ x: p[i], y: p[i + 1] }); return out; });
  const step = Math.max(1, Math.ceil(all.length / most));
  const mid = all.reduce((s, p) => ({ x: s.x + p.x / all.length, y: s.y + p.y / all.length }), { x: 0, y: 0 });
  // Corners lie on a wall as often as not: halfway to the middle is inside the building or before its door.
  return [mid, ...all.filter((_p, i) => i % step === 0).flatMap((p) => [p, { x: (p.x + mid.x) / 2, y: (p.y + mid.y) / 2 }])];
}

/** Which places show for tokens at `eyes` (null: someone who sees them all). list: [{ polygons, range }] in pixels. */
export const placesInRange = (list, eyes) => (eyes ? list.filter((z) => eyes.some((at) => gapTo(at, z.polygons) <= z.range)) : list);
