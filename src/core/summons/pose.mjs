import { isPlainObject } from "../deep.mjs";

/**
 * Picture summons (owner 2026-12-23, "like a Stand"). Pure.
 * A summon is either its own token on the map ("physical") or a picture on its summoner's token ("image"): in front of
 * it or behind it, moved and resized by hand. A picture summon still has a token (sheet, HP, fight, targets); that token
 * is drawn from its pose and follows the summoner's token, the host.
 * pose = { x, y (the picture's middle, from the host's middle), size (the picture's height), behind, flip, alpha,
 *          ratio (width / height of the picture) } — lengths are in host heights, so a grown host keeps the same pose.
 */
export const BODIES = Object.freeze(["physical", "image"]);
export const POSE_LIMITS = Object.freeze({ off: 5, minSize: 0.3, maxSize: 8, minAlpha: 0.15, minRatio: 0.1, maxRatio: 10 });
export const DEFAULT_POSE = Object.freeze({ x: -0.5, y: -0.45, size: 1.9, behind: true, flip: false, alpha: 1, ratio: 1 });
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, lo, hi, d) => (Number.isFinite(v) ? Math.round(clamp(v, lo, hi) * 1000) / 1000 : d);

export function readPose(p, base = DEFAULT_POSE) {
  const o = isPlainObject(p) ? p : {};
  const L = POSE_LIMITS;
  return {
    x: num(o.x, -L.off, L.off, base.x), y: num(o.y, -L.off, L.off, base.y), size: num(o.size, L.minSize, L.maxSize, base.size),
    behind: typeof o.behind === "boolean" ? o.behind : base.behind, flip: typeof o.flip === "boolean" ? o.flip : base.flip,
    alpha: num(o.alpha, L.minAlpha, 1, base.alpha), ratio: num(o.ratio, L.minRatio, L.maxRatio, base.ratio)
  };
}

/** Where the picture is. host: { x, y, w, h } (pixels, top-left) → { x, y, w, h } */
export function poseRect(pose, host) {
  const h = pose.size * host.h;
  const w = h * pose.ratio;
  return { x: host.x + host.w / 2 + pose.x * host.h - w / 2, y: host.y + host.h / 2 + pose.y * host.h - h / 2, w, h };
}

/** Dragged by dx, dy pixels. */
export const movePose = (pose, dx, dy, hostH) => readPose({ ...pose, x: pose.x + dx / hostH, y: pose.y + dy / hostH }, pose);

/** Its middle put on a point of the map (dropped there). */
export const poseAt = (pose, point, host) => readPose({ ...pose, x: (point.x - host.x - host.w / 2) / host.h, y: (point.y - host.y - host.h / 2) / host.h }, pose);

/** A corner ("nw" | "ne" | "sw" | "se") dragged by dx, dy pixels: same shape, the opposite corner stays where it is. */
export function resizePose(pose, corner, dx, dy, hostH) {
  const sx = corner.endsWith("e") ? 1 : -1;
  const sy = corner.startsWith("s") ? 1 : -1;
  const grow = (sy * dy + (sx * dx) / pose.ratio) / 2 / hostH;
  const size = clamp(pose.size + grow, POSE_LIMITS.minSize, POSE_LIMITS.maxSize);
  const d = size - pose.size;
  return readPose({ ...pose, size, x: pose.x + (sx * d * pose.ratio) / 2, y: pose.y + (sy * d) / 2 }, pose);
}

/** What is drawn over what: pictures in front (the last called on top), the host, pictures behind. → [id] top first */
export function stackOf(hostId, pictures) {
  const last = [...pictures].reverse();
  return [...last.filter((p) => !p.behind).map((p) => p.id), hostId, ...last.filter((p) => p.behind).map((p) => p.id)];
}

/**
 * Whose click is it: the first one, from the top, that is painted at that point. Nothing painted there, but inside the
 * host's square: the host (as Foundry does with a token's empty corners).
 * painted(id) → bool · inHost: the point is inside the host's square → id | null
 */
export function whoseClick(order, hostId, painted, inHost) {
  for (const id of order) if (painted(id)) return id;
  return inHost ? hostId : null;
}

/** What the picture's token is given so it sits on its pose. host: { x, y, w, h, elevation, sort } · grid: px per square */
export function poseToken(pose, host, grid) {
  const r = poseRect(pose, host);
  return {
    x: Math.round(r.x), y: Math.round(r.y), width: Math.max(0.1, r.w / grid), height: Math.max(0.1, r.h / grid),
    elevation: host.elevation ?? 0, sort: (host.sort ?? 0) + (pose.behind ? -1 : 1), alpha: pose.alpha
  };
}

const POSES_MAX = 40;
/** How each summoner left their picture summons: { [summon actor id]: pose }. */
export function readPoses(raw) {
  const out = {};
  if (!isPlainObject(raw)) return out;
  for (const [id, p] of Object.entries(raw)) if (/^[A-Za-z0-9]{1,24}$/.test(id) && isPlainObject(p) && Object.keys(out).length < POSES_MAX) out[id] = readPose(p);
  return out;
}

// ── A physical summon's square ─────────────────────────────────────────────────────────────────────────
/** Two rects sharing ground (sharing an edge does not count). */
const over = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
/** Squares between two rects (0 = touching), diagonals count as one. Everything in squares. */
export const squaresApart = (a, b) => Math.max(0, a.x - (b.x + b.w), b.x - (a.x + a.w), a.y - (b.y + b.h), b.y - (a.y + a.h));

/** May it stand there? spot, by, taken: rects in squares ({ x, y, w, h }); by null = nobody to measure from. */
export function spotOk(spot, { by, taken, range }) {
  if (taken.some((t) => over(spot, t))) return false;
  return !by || (!over(spot, by) && squaresApart(spot, by) < range);
}

/** The free spot closest to the summoner within range (its right side first), else null. */
export function nearestSpot({ w, h }, ctx) {
  const { by, range } = ctx;
  if (!by) return null;
  const reach = range + Math.ceil(Math.max(w, h));
  const all = [];
  for (let y = Math.floor(by.y) - reach; y <= Math.ceil(by.y + by.h) + range; y++) {
    for (let x = Math.floor(by.x) - reach; x <= Math.ceil(by.x + by.w) + range; x++) {
      const s = { x, y, w, h };
      if (!spotOk(s, ctx)) continue;
      const dx = x + w / 2 - by.x - by.w / 2;
      const dy = y + h / 2 - by.y - by.h / 2;
      all.push({ s, d: Math.hypot(dx, dy) - (dx > 0 && dy === 0 ? 0.01 : 0) });
    }
  }
  return all.sort((a, b) => a.d - b.d)[0]?.s ?? null;
}
