/**
 * Cutting a level's picture (plan decision 2): never resized, only cut. The mask is a small picture of what is solid:
 * { w, h, cell (map pixels per mask cell), on: Uint8Array (1 = something is drawn there) }.
 */
export const PIECE = 4096;
/**
 * Up to this size a full picture keeps its own file, byte for byte: the texture limit of ordinary graphics cards, and WebP's
 * own. Cutting an 8700 px JPEG without loss turned 13 MB into 90 MB of downloads and drew no faster (measured 2026-12-26).
 */
export const WHOLE = 16383;
/** Neighbouring pieces share these pixels, so no hairline shows between them when zoomed out. */
export const OVERLAP = 2;

/** The part of the picture that holds something, or null when it is empty. */
export function contentRect(mask, width, height) {
  let x0 = mask.w, y0 = mask.h, x1 = -1, y1 = -1;
  for (let y = 0; y < mask.h; y += 1) for (let x = 0; x < mask.w; x += 1) {
    if (!mask.on[y * mask.w + x]) continue;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (x1 < 0) return null;
  // One cell of air on each side: a soft edge is fainter than the mask can tell.
  const left = Math.max(0, Math.floor((x0 - 1) * mask.cell)), top = Math.max(0, Math.floor((y0 - 1) * mask.cell));
  return { x: left, y: top, width: Math.min(width, Math.ceil((x1 + 2) * mask.cell)) - left, height: Math.min(height, Math.ceil((y1 + 2) * mask.cell)) - top };
}

/** How a picture is stored → { whole, pieces: [{ x, y, width, height }] }. */
export function cutPlan(rect, width, height, { piece = PIECE, whole = WHOLE, overlap = OVERLAP } = {}) {
  if (!rect) return { whole: false, pieces: [] };
  const share = (rect.width * rect.height) / (width * height);
  if (width <= whole && height <= whole && share > 0.6) return { whole: true, pieces: [{ x: 0, y: 0, width, height }] };
  const step = piece - overlap;
  const cuts = (from, size) => {
    const n = Math.max(1, Math.ceil((size - overlap) / step));
    const each = Math.ceil((size - overlap) / n);
    return Array.from({ length: n }, (_, i) => ({ at: from + i * each, size: Math.min(each + overlap, size - i * each) }));
  };
  return { whole: false, pieces: cuts(rect.y, rect.height).flatMap((r) => cuts(rect.x, rect.width).map((c) => ({ x: c.at, y: r.at, width: c.size, height: r.size }))) };
}

/** Pieces with nothing drawn in them are not stored at all. */
export function solidPieces(pieces, mask) {
  return pieces.filter((p) => {
    const x1 = Math.min(mask.w, Math.ceil((p.x + p.width) / mask.cell)), y1 = Math.min(mask.h, Math.ceil((p.y + p.height) / mask.cell));
    for (let y = Math.max(0, Math.floor(p.y / mask.cell)); y < y1; y += 1) for (let x = Math.max(0, Math.floor(p.x / mask.cell)); x < x1; x += 1) if (mask.on[y * mask.w + x]) return true;
    return false;
  });
}

/**
 * The floor's outline with its holes, as map polygons: [{ hole, points: [x, y, ...] }], biggest first. Used for the native
 * surface, so a roof hides only where it really is and a hole stays open.
 */
export function outlines(mask, { minCells = 12, tolerance = 1 } = {}) {
  const { w, h, on, cell } = mask;
  const solid = (x, y) => x >= 0 && y >= 0 && x < w && y < h && on[y * w + x] === 1;
  // Cell borders with the solid side on the right; walked nose to tail they close into loops.
  const from = new Map();
  const add = (x, y, dir) => { const k = y * (w + 1) + x; (from.get(k) ?? from.set(k, []).get(k)).push(dir); };
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    if (!solid(x, y)) continue;
    if (!solid(x, y - 1)) add(x, y, 0);
    if (!solid(x + 1, y)) add(x + 1, y, 1);
    if (!solid(x, y + 1)) add(x + 1, y + 1, 2);
    if (!solid(x - 1, y)) add(x, y + 1, 3);
  }
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
  const loops = [];
  for (const [key, dirs] of from) {
    while (dirs.length) {
      let x = key % (w + 1), y = Math.floor(key / (w + 1)), dir = dirs.pop();
      const pts = [];
      let last = -1;
      for (;;) {
        if (dir !== last) pts.push([x, y]);
        last = dir;
        x += DX[dir]; y += DY[dir];
        const here = from.get(y * (w + 1) + x);
        if (!here?.length) break;
        // At a pinch point turn right first: two rooms touching at a corner stay two loops.
        const pick = [(dir + 1) % 4, dir, (dir + 3) % 4].find((d) => here.includes(d));
        if (pick === undefined) break;
        here.splice(here.indexOf(pick), 1);
        dir = pick;
      }
      loops.push(pts);
    }
  }
  return loops.map((pts) => ({ area: areaOf(pts), pts })).filter((l) => Math.abs(l.area) >= minCells)
    .sort((a, b) => Math.abs(b.area) - Math.abs(a.area))
    .map((l) => ({ hole: l.area < 0, points: simplify(l.pts, tolerance).flatMap(([x, y]) => [Math.round(x * cell), Math.round(y * cell)]) }))
    .filter((l) => l.points.length >= 6);
}

function areaOf(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i += 1) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]; s += x1 * y2 - x2 * y1; }
  return s / 2;
}

/** Fewer corners, never further than `tol` cells from the real edge. */
export function simplify(pts, tol) {
  if (pts.length <= 4) return pts;
  // Cut the ring at its two most distant corners, so neither half starts on a corner that should go.
  let far = 0, best = -1;
  pts.forEach(([x, y], i) => { const d = (x - pts[0][0]) ** 2 + (y - pts[0][1]) ** 2; if (d > best) { best = d; far = i; } });
  const half = (a) => {
    const keep = new Uint8Array(a.length);
    keep[0] = keep[a.length - 1] = 1;
    const stack = [[0, a.length - 1]];
    while (stack.length) {
      const [s, e] = stack.pop();
      const [x1, y1] = a[s], [x2, y2] = a[e];
      const len = Math.hypot(x2 - x1, y2 - y1) || 1;
      let at = -1, max = tol;
      for (let i = s + 1; i < e; i += 1) { const d = Math.abs((a[i][0] - x1) * (y2 - y1) - (a[i][1] - y1) * (x2 - x1)) / len; if (d > max) { max = d; at = i; } }
      if (at > 0) { keep[at] = 1; stack.push([s, at], [at, e]); }
    }
    return a.filter((_, i) => keep[i]);
  };
  return [...half(pts.slice(0, far + 1)).slice(0, -1), ...half([...pts.slice(far), pts[0]]).slice(0, -1)];
}

/** Video memory of the stored pieces in bytes (4 per pixel, a third more for the zoomed-out copies). */
export const memoryOf = (pieces) => Math.round(pieces.reduce((s, p) => s + p.width * p.height, 0) * 4 * (4 / 3));
