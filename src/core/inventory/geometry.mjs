/**
 * Inventory geometry (spec inventory R3-R9, ADR 0008). Pure.
 * A shape is a connected, non-empty list of [x, y] cells, normalised to start at 0,0.
 * Rotation is 0, 90, 180 or 270 only; anything else is rejected, never coerced (R4).
 */
export const ROTATIONS = Object.freeze([0, 90, 180, 270]);
export const SHAPE_BOX = 10;
export const ONE_CELL = Object.freeze([[0, 0]]);

const key = (x, y) => `${x},${y}`;

export function normalizeShape(cells) {
  if (!Array.isArray(cells) || !cells.length) return ONE_CELL.map((c) => [...c]);
  const minX = Math.min(...cells.map((c) => c[0]));
  const minY = Math.min(...cells.map((c) => c[1]));
  const seen = new Set();
  const out = [];
  for (const [x, y] of cells) {
    const k = key(x - minX, y - minY);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push([x - minX, y - minY]);
  }
  return out.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}

/** Problems with a shape, or [] (R22): empty, too big, disconnected, non-integer. */
export function validateShape(cells) {
  if (!Array.isArray(cells) || !cells.length) return ["shape: at least one cell"];
  if (!cells.every((c) => Array.isArray(c) && c.length === 2 && c.every(Number.isInteger))) return ["shape: cells must be whole numbers"];
  const s = normalizeShape(cells);
  const errors = [];
  const { w, h } = sizeOf(s);
  if (w > SHAPE_BOX || h > SHAPE_BOX) errors.push(`shape: fits in ${SHAPE_BOX}×${SHAPE_BOX}`);
  if (!isConnected(s)) errors.push("shape: cells must touch each other");
  return errors;
}

export function isConnected(cells) {
  const all = new Set(cells.map(([x, y]) => key(x, y)));
  const seen = new Set([key(...cells[0])]);
  const stack = [cells[0]];
  while (stack.length) {
    const [x, y] = stack.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = key(x + dx, y + dy);
      if (all.has(k) && !seen.has(k)) { seen.add(k); stack.push([x + dx, y + dy]); }
    }
  }
  return seen.size === all.size;
}

export function sizeOf(cells) {
  return { w: Math.max(...cells.map((c) => c[0])) + 1, h: Math.max(...cells.map((c) => c[1])) + 1 };
}

/** Cells of `shape` turned clockwise by `rot` degrees, normalised. */
const checkRot = (rot) => { if (!ROTATIONS.includes(rot)) throw new RangeError(`rotation must be one of ${ROTATIONS.join(", ")}`); };

export function rotateShape(shape, rot) {
  checkRot(rot);
  const turn = ([x, y]) => [-y, x];
  let cells = shape.map((c) => [...c]);
  for (let i = 0; i < rot / 90; i++) cells = cells.map(turn);
  return normalizeShape(cells);
}

/** Where one cell of the unrotated shape lands after rotation (to keep the grabbed cell under the pointer, R5). */
export function rotateCell(shape, cell, rot) {
  checkRot(rot);
  const marked = shape.map((c) => ({ c, hit: c[0] === cell[0] && c[1] === cell[1] }));
  const turn = ([x, y]) => [-y, x];
  let cells = marked.map((m) => m.c);
  for (let i = 0; i < rot / 90; i++) cells = cells.map(turn);
  const minX = Math.min(...cells.map((c) => c[0]));
  const minY = Math.min(...cells.map((c) => c[1]));
  const idx = marked.findIndex((m) => m.hit);
  return idx < 0 ? [0, 0] : [cells[idx][0] - minX, cells[idx][1] - minY];
}

/** Absolute cells for a shape placed with its top-left at x, y and rotation rot. */
export function footprint(shape, { x, y, rot = 0 }) {
  return rotateShape(shape, rot).map(([cx, cy]) => [x + cx, y + cy]);
}

/**
 * Can these absolute cells be used? (R7, R9) One verdict used by ghost, hover and drop alike.
 * @param {{ cols: number, rows: number, occupancy: Map<string,string> }} board
 * @returns {{ ok: true } | { ok: false, reason: "outside" | "occupied", blocker?: string }}
 */
export function cellsFree(board, cells, ignoreId = null) {
  for (const [x, y] of cells) {
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= board.cols || y >= board.rows || board.blocked?.has(key(x, y))) return { ok: false, reason: "outside" };
    const who = board.occupancy.get(key(x, y));
    if (who && who !== ignoreId) return { ok: false, reason: "occupied", blocker: who };
  }
  return { ok: true };
}

/**
 * Top-left position for a piece dragged by `grab` (a cell of the rotated shape) and released over `cell` (R5-R8).
 */
/**
 * Outline of a shape drawn cell by cell (owner: one border around the whole item, never between its cells).
 * For each cell: the CSS border-width "top right bottom left", 1px only where no other cell of the shape touches.
 */
export function cellEdges(cells, px = 1) {
  const set = new Set(cells.map(([x, y]) => `${x},${y}`));
  const side = (x, y) => (set.has(`${x},${y}`) ? "0" : `${px}px`);
  return cells.map(([x, y]) => `${side(x, y - 1)} ${side(x + 1, y)} ${side(x, y + 1)} ${side(x - 1, y)}`);
}

/** CSS clip-path covering exactly the shape's cells (pixels, cell size `c`): nothing of the item shows over its empty corners. */
export function shapeClip(cells, c) {
  return `path('${cells.map(([x, y]) => `M${x * c} ${y * c}h${c}v${c}h${-c}Z`).join("")}')`;
}

export const originFor = (cell, grab) => ({ x: cell[0] - grab[0], y: cell[1] - grab[1] });

export { key as cellKey };
