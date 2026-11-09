import { rarityColorVar } from "../../core/rarity.mjs";
import { stackArtFor, layerStyle } from "../../core/items/looks.mjs";
import { sizeOf, rotateShape, cellEdges, shapeClip } from "../../core/inventory/geometry.mjs";

export const CELL = 52;

/**
 * Inventory tab view (spec inventory R1-R2, R19, R32-R33; design m4 Main/Simple). Pure.
 * @param {object} board  inventory.board(actor)
 */
/** Per-item art transform, applied after the tile's centring and turn so it turns with the item (inventory R23). */
const artTransform = (a) => (a ? `translate(${a.x}%, ${a.y}%) rotate(${a.rot}deg) scale(${a.scale / 100})` : "none");

export function buildInventoryContext(board, { editable, localize, format, plainDefault = false }) {
  const complex = board.mode === "complex";
  const tile = (it) => {
    const shape = it.shape ?? [[0, 0]];
    const turned = complex ? rotateShape(shape, it.rot ?? 0) : [[0, 0]];
    const { w, h } = sizeOf(turned);
    const base = complex ? sizeOf(shape) : { w: 1, h: 1 };
    const rect = complex && turned.length !== w * h;
    // Items R79: stack artwork for this quantity (a replacement image, or a pile of copies).
    const stack = stackArtFor({ stackArt: it.stackArt }, it.quantity ?? 1);
    return {
      id: it.id, name: it.name, img: stack?.img ?? it.img, color: rarityColorVar(it.rarity),
      pile: stack?.layers ? stack.layers.map((l) => ({ style: layerStyle(l) })) : null,
      qty: it.quantity > 1 ? `×${it.quantity}` : "",
      left: (it.x ?? 0) * CELL, top: (it.y ?? 0) * CELL, width: w * CELL, height: h * CELL,
      cells: rect ? turned.map(([x, y], i, all) => ({ left: x * CELL, top: y * CELL, edges: cellEdges(all)[i] })) : null,
      clip: rect ? shapeClip(turned, CELL) : "none",
      imgW: base.w * CELL - 10, imgH: base.h * CELL - 10,
      plain: it.plainIcon ?? plainDefault, rot: it.rot ?? 0, art: artTransform(it.art), shape: JSON.stringify(shape), stackKey: it.stackKey ?? ""
    };
  };
  return {
    complex,
    editable,
    cell: CELL,
    gridWidth: board.cols * CELL,
    gridHeight: board.rows * CELL,
    slotCells: complex ? [] : Array.from({ length: board.slots }, (_, i) => ({ i, left: (i % board.cols) * CELL, top: Math.floor(i / board.cols) * CELL })),
    gridHeightSimple: Math.ceil(board.slots / board.cols) * CELL,
    items: board.placed.map(tile),
    overflow: board.overflow.map((it) => ({ ...tile({ ...it, x: 0, y: 0, rot: 0 }), reason: localize(`BUXA.Inv.Overflow.${it.reason}`) })),
    usedText: format(complex ? "BUXA.Inv.Cells" : "BUXA.Inv.Slots", { used: board.used, total: board.capacity }),
    weight: board.weight.enabled ? { text: `${board.weight.total} / ${board.weight.capacity}`, over: board.weight.over } : null
  };
}
