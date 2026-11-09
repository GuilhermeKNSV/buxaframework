import { normalizeShape, sizeOf, cellKey, SHAPE_BOX, cellEdges, shapeClip } from "../../core/inventory/geometry.mjs";

export const PAINT_CELL = 36;
export const PAINT_MIN = 7;
export const ART_DEFAULT = Object.freeze({ scale: 100, rot: 0, x: 0, y: 0 });

/** Inline transform for item art inside its footprint (shared with the inventory tiles). */
export const artStyle = (art) => {
  const a = { ...ART_DEFAULT, ...(art ?? {}) };
  return `translate(calc(-50% + ${a.x}%), calc(-50% + ${a.y}%)) rotate(${a.rot}deg) scale(${a.scale / 100})`;
};

/**
 * "Shape & stacking" group of the item configuration (inventory R22-R23, R44; items R43, R78; design m4/ShapeConfig).
 * Pure. The shape is drawn with a one-cell margin so cells can be added on every side.
 */
export function buildShapeView(draft, { img, rarityColor, localize: L, format: F }) {
  const shape = normalizeShape(draft.shape);
  const { w, h } = sizeOf(shape);
  const art = { ...ART_DEFAULT, ...(draft.art ?? {}) };
  // The painter grows with the shape (always one free cell around it) and keeps the shape centred.
  const cols = Math.max(PAINT_MIN, w + 2);
  const rows = Math.max(PAINT_MIN, h + 2);
  const offX = Math.floor((cols - w) / 2);
  const offY = Math.floor((rows - h) / 2);
  const painted = new Set(shape.map(([x, y]) => cellKey(x, y)));
  const candidates = new Map();
  for (const [x, y] of shape) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [cx, cy] = [x + dx, y + dy];
      const grows = (cx < 0 || cx >= w ? 1 : 0) + w > SHAPE_BOX || (cy < 0 || cy >= h ? 1 : 0) + h > SHAPE_BOX;
      if (!painted.has(cellKey(cx, cy)) && !grows) candidates.set(cellKey(cx, cy), [cx, cy]);
    }
  }
  const pos = (x, y) => ({ x, y, left: (x + offX) * PAINT_CELL, top: (y + offY) * PAINT_CELL });
  return {
    paint: {
      width: cols * PAINT_CELL, height: rows * PAINT_CELL, cell: PAINT_CELL, color: rarityColor, img,
      cells: shape.map(([x, y], i) => ({ ...pos(x, y), edges: cellEdges(shape)[i] })),
      candidates: [...candidates.values()].map(([x, y]) => pos(x, y)),
      box: { left: offX * PAINT_CELL, top: offY * PAINT_CELL, width: w * PAINT_CELL, height: h * PAINT_CELL },
      artStyle: artStyle(art),
      sizeText: F("BUXA.Config.Shape.Size", { w, h, n: shape.length }),
      canReset: shape.length > 1 || draft.art
    },
    art,
    stack: { on: Boolean(draft.stack), max: draft.stack?.max ?? 99, storage: false },
    invPreview: { cell: 36, width: 6 * 36, height: 4 * 36, color: rarityColor, img, w: w * 36, h: h * 36,
      cells: shape.length !== w * h ? shape.map(([x, y], i) => ({ left: x * 36, top: y * 36, edges: cellEdges(shape)[i] })) : null, artStyle: artStyle(art),
      clip: shape.length !== w * h ? shapeClip(shape, 36) : "none" },
    hint: L("BUXA.Config.Shape.Hint")
  };
}

/** Add a cell next to the shape (never a disconnected one). */
export function addCell(shape, cell) {
  const s = normalizeShape(shape);
  const touches = s.some(([x, y]) => Math.abs(x - cell[0]) + Math.abs(y - cell[1]) === 1);
  if (!touches || s.some(([x, y]) => x === cell[0] && y === cell[1])) return s;
  return normalizeShape([...s, cell]);
}

/** Remove a cell unless that would split or empty the shape (inventory R44). */
export function removeCell(shape, cell, isConnected) {
  const s = normalizeShape(shape);
  const rest = s.filter(([x, y]) => !(x === cell[0] && y === cell[1]));
  if (!rest.length || rest.length === s.length || !isConnected(rest)) return { shape: s, refused: true };
  return { shape: normalizeShape(rest), refused: false };
}
