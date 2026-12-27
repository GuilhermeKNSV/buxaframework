/**
 * The wall engine of Buxa Mapping (plan decision 16): snapping, painting a part of a wall into a door or window, sliding and
 * resizing it, moving a corner with everything that meets there, and closing small gaps. Pure geometry.
 *
 * wall: { id, c: [x1, y1, x2, y2], kind, ...look }. Callers pass the walls of ONE level.
 * An edit is { update: [{ id, c }], create: [{ c, ...look }], remove: [id] }, or null when there is nothing to do.
 */
const LOOK_KEYS = ["kind", "move", "light", "sight", "sound", "door", "ds", "dir"];
const lookOf = (w) => Object.fromEntries(LOOK_KEYS.filter((k) => w[k] !== undefined).map((k) => [k, w[k]]));
const sameLook = (a, b) => LOOK_KEYS.every((k) => (a[k] ?? null) === (b[k] ?? null));
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
const isEmpty = (e) => !e.update.length && !e.create.length && !e.remove.length;

/** Nearest point of a wall → { x, y, d (distance), t (pixels from its first end), length }. */
export function nearestOn(c, p) {
  const [x1, y1, x2, y2] = c;
  const length = dist(x1, y1, x2, y2);
  if (!length) return { x: x1, y: y1, d: dist(x1, y1, p.x, p.y), t: 0, length };
  const ux = (x2 - x1) / length, uy = (y2 - y1) / length;
  const t = Math.max(0, Math.min(length, (p.x - x1) * ux + (p.y - y1) * uy));
  const x = x1 + ux * t, y = y1 + uy * t;
  return { x, y, d: dist(x, y, p.x, p.y), t, length };
}

/** The wall under the pointer, or null. */
export function wallAt(walls, p, reach) {
  let best = null;
  for (const w of walls) {
    const n = nearestOn(w.c, p);
    if (n.d <= reach && (!best || n.d < best.d)) best = { wall: w, ...n };
  }
  return best;
}

/**
 * Where a click lands: another wall's end, then a wall's line, then 45° steps from the last point and the same height or
 * side as another corner. → { x, y, kind: "end" | "line" | "guide" | "free", guides: [[x1, y1, x2, y2]] }
 * o: { reach, from: { x, y } | null, off }
 */
export function snapPoint(walls, p, { reach = 12, from = null, off = false } = {}) {
  const free = { x: Math.round(p.x), y: Math.round(p.y), kind: "free", guides: [] };
  if (off) return free;
  const ends = walls.flatMap((w) => [{ x: w.c[0], y: w.c[1] }, { x: w.c[2], y: w.c[3] }]);
  let end = null;
  for (const e of ends) { const d = dist(e.x, e.y, p.x, p.y); if (d <= reach && (!end || d < end.d)) end = { ...e, d }; }
  if (end) return { x: end.x, y: end.y, kind: "end", guides: [] };

  // The straight line the new wall would follow, when the pointer is near one of the 45° steps.
  let ray = null;
  if (from && dist(from.x, from.y, p.x, p.y) > reach) {
    const a = Math.round(Math.atan2(p.y - from.y, p.x - from.x) / (Math.PI / 4)) * (Math.PI / 4);
    const ux = Math.cos(a), uy = Math.sin(a);
    const t = (p.x - from.x) * ux + (p.y - from.y) * uy;
    const q = { x: from.x + ux * t, y: from.y + uy * t };
    if (dist(q.x, q.y, p.x, p.y) <= reach) ray = { ...q, ux, uy };
  }
  const line = wallAt(walls, p, reach);
  if (line) {
    // Straight AND on the wall when both are within reach, so a wall meets another at a right angle.
    const [x1, y1, x2, y2] = line.wall.c;
    const cross = ray ? ray.ux * (y2 - y1) - ray.uy * (x2 - x1) : 0;
    if (ray && Math.abs(cross) > 1e-6) {
      const k = ((x1 - from.x) * (y2 - y1) - (y1 - from.y) * (x2 - x1)) / cross;
      const q = { x: from.x + ray.ux * k, y: from.y + ray.uy * k };
      if (dist(q.x, q.y, p.x, p.y) <= reach && nearestOn(line.wall.c, q).d < 1) return { x: Math.round(q.x), y: Math.round(q.y), kind: "line", guides: [[from.x, from.y, q.x, q.y]] };
    }
    return { x: Math.round(line.x), y: Math.round(line.y), kind: "line", guides: [] };
  }

  const near = (axis) => ends.reduce((b, e) => { const d = Math.abs(e[axis] - p[axis]); return d <= reach / 2 && (!b || d < b.d) ? { ...e, d } : b; }, null);
  const vx = near("x"), hy = near("y");
  let x = p.x, y = p.y;
  const guides = [];
  if (ray) {
    x = ray.x; y = ray.y;
    guides.push([from.x, from.y, x, y]);
    // Along a level ray only the length is free: let it stop level with another corner.
    if (Math.abs(ray.uy) < 1e-6 && vx) { x = vx.x; guides.push([vx.x, vx.y, x, y]); }
    if (Math.abs(ray.ux) < 1e-6 && hy) { y = hy.y; guides.push([hy.x, hy.y, x, y]); }
  } else {
    if (vx) { x = vx.x; guides.push([vx.x, vx.y, vx.x, p.y]); }
    if (hy) { y = hy.y; guides.push([hy.x, hy.y, p.x, hy.y]); }
  }
  return guides.length ? { x: Math.round(x), y: Math.round(y), kind: "guide", guides } : free;
}

/** Every piece of the same straight wall, end to end, with its place along the line: [{ wall, a, b }] sorted. */
function runOf(walls, start, tol = 2) {
  const [x1, y1, x2, y2] = start.c;
  const len = dist(x1, y1, x2, y2);
  if (!len) return null;
  const ux = (x2 - x1) / len, uy = (y2 - y1) / len;
  const at = (x, y) => (x - x1) * ux + (y - y1) * uy;
  const off = (x, y) => Math.abs((x - x1) * uy - (y - y1) * ux);
  const parts = walls.filter((w) => off(w.c[0], w.c[1]) <= tol && off(w.c[2], w.c[3]) <= tol).map((w) => {
    const s = at(w.c[0], w.c[1]), e = at(w.c[2], w.c[3]);
    return { wall: w, a: Math.min(s, e), b: Math.max(s, e), flip: e < s };
  }).sort((p, q) => p.a - q.a);
  const i = parts.findIndex((p) => p.wall === start);
  let lo = i, hi = i, from = parts[i].a, to = parts[i].b;
  while (lo > 0 && parts[lo - 1].b >= from - tol) { lo -= 1; from = Math.min(from, parts[lo].a); }
  while (hi < parts.length - 1 && parts[hi + 1].a <= to + tol) { hi += 1; to = Math.max(to, parts[hi].b); }
  const point = (t) => [Math.round(x1 + ux * t), Math.round(y1 + uy * t)];
  return { parts: parts.slice(lo, hi + 1), from, to, at, point };
}

/** What a stroke over a wall covers → { run, a, b } or null. A stroke shorter than `min` becomes `usual` wide around it. */
function strokeOf(walls, p0, p1, { reach, min, usual }) {
  const hit = wallAt(walls, p0, reach) ?? wallAt(walls, p1, reach);
  const run = hit && runOf(walls, hit.wall);
  if (!run) return null;
  const clamp = (t) => Math.max(run.from, Math.min(run.to, t));
  let a = clamp(Math.min(run.at(p0.x, p0.y), run.at(p1.x, p1.y))), b = clamp(Math.max(run.at(p0.x, p0.y), run.at(p1.x, p1.y)));
  if (b - a < min) {
    const w = Math.min(usual ?? min, run.to - run.from), mid = Math.max(run.from + w / 2, Math.min(run.to - w / 2, (a + b) / 2));
    a = mid - w / 2; b = mid + w / 2;
  }
  // No slivers: a rest too short to be a wall joins the painted part.
  if (a - run.from < min) a = run.from;
  if (run.to - b < min) b = run.to;
  return b - a > 0 ? { run, a, b } : null;
}

/** The part that would change, for the light shown before the mouse is let go: [x1, y1, x2, y2] or null. */
export function paintPreview(walls, p0, p1, { reach = 14, min = 10, usual } = {}) {
  const s = strokeOf(walls, p0, p1, { reach, min, usual });
  return s && [...s.run.point(s.a), ...s.run.point(s.b)];
}

/**
 * Paint a part of a wall with a look: a door, a window, or plain wall again. Pieces with the same look that touch become one,
 * so painting Wall over a door leaves the wall as it was.
 */
export function paint(walls, p0, p1, { look, reach = 14, min = 10, usual } = {}) {
  const s = strokeOf(walls, p0, p1, { reach, min, usual });
  return s && rewrite(s.run, s.a, s.b, look);
}

function rewrite(run, a, b, look) {
  const pieces = [];
  for (const p of run.parts) {
    if (p.b <= a || p.a >= b) { pieces.push({ ...p, look: lookOf(p.wall), old: true }); continue; }
    if (p.a < a) pieces.push({ ...p, b: a, look: lookOf(p.wall), old: true });
    if (p.b > b) pieces.push({ ...p, a: b, look: lookOf(p.wall), old: !(p.a < a) });
  }
  pieces.push({ wall: null, a, b, look, old: false });
  pieces.sort((x, y) => x.a - y.a);
  // Doors stay their own piece; two plain walls (or windows) that touch, one of them painted now, are one.
  const out = [];
  for (const p of pieces) {
    const last = out.at(-1);
    const touchesNew = last && (last.wall === null || p.wall === null || last.fresh);
    if (last && touchesNew && !look.door && Math.abs(last.b - p.a) <= 2 && sameLook(last.look, p.look)) {
      last.b = p.b; last.fresh = true;
      if (!last.old && p.old) { last.wall = p.wall; last.old = true; last.flip = p.flip; }
    } else out.push({ ...p });
  }
  const edit = { update: [], create: [], remove: [] };
  const kept = new Set();
  for (const p of out) {
    if (p.b - p.a < 0.5) continue;
    const c = p.flip ? [...run.point(p.b), ...run.point(p.a)] : [...run.point(p.a), ...run.point(p.b)];
    if (p.old && p.wall) {
      kept.add(p.wall.id);
      if (c.some((v, i) => v !== p.wall.c[i]) && !(Math.abs(p.a - run.at(p.wall.c[p.flip ? 2 : 0], p.wall.c[p.flip ? 3 : 1])) < 0.5 && Math.abs(p.b - run.at(p.wall.c[p.flip ? 0 : 2], p.wall.c[p.flip ? 1 : 3])) < 0.5)) edit.update.push({ id: p.wall.id, c });
    } else edit.create.push({ ...p.look, c });
  }
  edit.remove = run.parts.map((p) => p.wall.id).filter((id) => !kept.has(id));
  return isEmpty(edit) ? null : edit;
}

/**
 * Resize or slide a door / window along its wall; the wall on both sides follows.
 * grab: "start" | "end" | "middle"; by: the pointer now, from: the pointer when it was grabbed (middle only).
 */
export function slideOpening(walls, id, grab, by, { from = null, min = 10 } = {}) {
  const door = walls.find((w) => w.id === id);
  const run = door && runOf(walls, door);
  const i = run ? run.parts.findIndex((p) => p.wall === door) : -1;
  if (i < 0) return null;
  const me = run.parts[i], prev = run.parts[i - 1], next = run.parts[i + 1];
  // Only plain neighbours give way; another door or a free end stops it.
  const lo = prev && prev.wall.kind === "wall" ? prev.a : me.a, hi = next && next.wall.kind === "wall" ? next.b : me.b;
  let { a, b } = me;
  const t = run.at(by.x, by.y);
  if (grab === "middle") {
    const w = b - a, shift = from ? t - run.at(from.x, from.y) : t - (a + b) / 2;
    a = Math.max(lo, Math.min(hi - w, a + shift)); b = a + w;
  } else if ((grab === "start") !== me.flip) a = Math.max(lo, Math.min(b - min, t));
  else b = Math.min(hi, Math.max(a + min, t));
  if (Math.abs(a - me.a) < 0.5 && Math.abs(b - me.b) < 0.5) return null;
  const edit = { update: [], create: [], remove: [] };
  const put = (p, s, e) => edit.update.push({ id: p.wall.id, c: p.flip ? [...run.point(e), ...run.point(s)] : [...run.point(s), ...run.point(e)] });
  put(me, a, b);
  if (prev && prev.wall.kind === "wall" && a !== me.a) { if (a - prev.a < 1) edit.remove.push(prev.wall.id); else put(prev, prev.a, a); }
  if (next && next.wall.kind === "wall" && b !== me.b) { if (next.b - b < 1) edit.remove.push(next.wall.id); else put(next, b, next.b); }
  // Slid away from a free end or another door: the space left behind is wall again.
  const wallLook = lookOf((prev?.wall.kind === "wall" ? prev : next)?.wall ?? {});
  if (wallLook.kind === "wall") {
    if (!(prev && prev.wall.kind === "wall") && a - me.a > 0.5) edit.create.push({ ...wallLook, c: [...run.point(me.a), ...run.point(a)] });
    if (!(next && next.wall.kind === "wall") && me.b - b > 0.5) edit.create.push({ ...wallLook, c: [...run.point(b), ...run.point(me.b)] });
  }
  return edit;
}

/**
 * Drag a corner: every wall that meets there follows. A straight wall made of several pieces turns as one, so its doors stay in
 * line and keep their width and place (they only shrink together when the wall gets too short), and walls that end on it stay
 * on it. A wall squeezed to nothing goes away.
 */
export function moveCorner(walls, corner, to, tol = 2) {
  const x = Math.round(to.x), y = Math.round(to.y), at = new Map(), key = (px, py) => `${px},${py}`;
  const ends = walls.flatMap((w) => [[w.c[0], w.c[1]], [w.c[2], w.c[3]]]);
  const here = ([px, py]) => dist(px, py, corner.x, corner.y) <= tol;
  for (const e of ends) if (here(e)) at.set(key(...e), [x, y]);
  for (const w of walls) {
    if (!here([w.c[0], w.c[1]]) && !here([w.c[2], w.c[3]])) continue;
    const run = runOf(walls, w, tol);
    if (!run || run.parts.length < 2) continue;
    const t = run.at(corner.x, corner.y), far = Math.abs(t - run.from) <= tol ? run.to : Math.abs(t - run.to) <= tol ? run.from : null;
    if (far === null) continue; // a corner in the middle of a straight wall bends it there
    const [fx, fy] = run.point(far), full = Math.abs(t - far), next = dist(fx, fy, x, y);
    const on = ends.filter((e) => !here(e) && !at.has(key(...e))).map((e) => ({ e, d: Math.abs(run.at(...e) - far), s: run.at(...e) }))
      .filter(({ e, d, s }) => d > tol && s > run.from && s < run.to && nearestOn([fx, fy, corner.x, corner.y], { x: e[0], y: e[1] }).d <= tol);
    const k = on.length && Math.max(...on.map((o) => o.d)) > next - tol ? next / full : 1;
    if (next) for (const { e, d } of on) at.set(key(...e), [Math.round(fx + ((x - fx) / next) * d * k), Math.round(fy + ((y - fy) / next) * d * k)]);
  }
  const edit = { update: [], create: [], remove: [] };
  for (const w of walls) {
    const c = [...(at.get(key(w.c[0], w.c[1])) ?? w.c.slice(0, 2)), ...(at.get(key(w.c[2], w.c[3])) ?? w.c.slice(2))];
    if (c.every((v, i) => v === w.c[i])) continue;
    if (c[0] === c[2] && c[1] === c[3]) edit.remove.push(w.id); else edit.update.push({ id: w.id, c });
  }
  return isEmpty(edit) ? null : edit;
}

/** Close near misses on a whole floor: ends close to each other meet, an end that stops just short of a wall reaches it. */
export function joinGaps(walls, tol = 12) {
  const next = new Map(walls.map((w) => [w.id, [...w.c]]));
  const ends = walls.flatMap((w) => [[w.id, 0], [w.id, 2]]);
  const at = ([id, k]) => { const c = next.get(id); return { x: c[k], y: c[k + 1] }; };
  const groups = [];
  for (const e of ends) {
    const p = at(e);
    const g = groups.find((o) => dist(o.x, o.y, p.x, p.y) <= tol && !o.ends.some(([id]) => id === e[0]));
    if (g) g.ends.push(e); else groups.push({ ...p, ends: [e] });
  }
  const free = new Set();
  for (const g of groups) {
    for (const [id, k] of g.ends) { const c = next.get(id); c[k] = g.x; c[k + 1] = g.y; }
    if (g.ends.length === 1) free.add(g);
  }
  for (const g of free) {
    const [[id, k]] = g.ends;
    let best = null;
    for (const [other, c] of next) {
      if (other === id) continue;
      const n = nearestOn(c, g);
      if (n.d > 0.5 && n.d <= tol && (!best || n.d < best.d)) best = n;
    }
    if (best) { const c = next.get(id); c[k] = Math.round(best.x); c[k + 1] = Math.round(best.y); }
  }
  const edit = { update: [], create: [], remove: [] };
  for (const w of walls) {
    const c = next.get(w.id);
    if (c[0] === c[2] && c[1] === c[3]) edit.remove.push(w.id);
    else if (c.some((v, i) => v !== w.c[i])) edit.update.push({ id: w.id, c });
  }
  return isEmpty(edit) ? null : edit;
}

/** Move whole walls; every other wall that meets one of their corners follows with that end. */
export function moveWalls(walls, ids, dx, dy, tol = 2) {
  const me = new Set(ids), corners = walls.filter((w) => me.has(w.id)).flatMap((w) => [[w.c[0], w.c[1]], [w.c[2], w.c[3]]]);
  const edit = { update: [], create: [], remove: [] };
  const mx = Math.round(dx), my = Math.round(dy);
  if (!mx && !my) return null;
  for (const w of walls) {
    const c = [...w.c];
    for (const k of [0, 2]) if (me.has(w.id) || corners.some(([x, y]) => dist(x, y, c[k], c[k + 1]) <= tol)) { c[k] += mx; c[k + 1] += my; }
    if (c.every((v, i) => v === w.c[i])) continue;
    if (c[0] === c[2] && c[1] === c[3]) edit.remove.push(w.id); else edit.update.push({ id: w.id, c });
  }
  return isEmpty(edit) ? null : edit;
}

/** A new corner in the middle of a wall. */
export function splitWall(walls, id, p, min = 6) {
  const w = walls.find((o) => o.id === id), n = w && nearestOn(w.c, p);
  if (!n || n.t < min || n.length - n.t < min) return null;
  const x = Math.round(n.x), y = Math.round(n.y);
  return { update: [{ id, c: [w.c[0], w.c[1], x, y] }], create: [{ ...lookOf(w), c: [x, y, w.c[2], w.c[3]] }], remove: [] };
}
