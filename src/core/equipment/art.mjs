/**
 * How an item's picture sits in an equipment slot (equipment R26, R36, R37; design m5/ArtOptions, m5/ArtEditor;
 * owner pick 2026-11-09: Diagonal as the world default). Pure.
 *
 * World default: layout.art ("fit" | "fill" | "diagonal"). Per item: rules.equipArt = { fill?, sizes?: { <size>: adj } }
 * adj = { x, y (% of the slot, -100..100), zoom (0.25..4), rot (-180..180 degrees, added to the fill's own turn) }.
 * Pictures are treated as square (Foundry item icons are), drawn diagonally (hilt bottom-left, tip top-right).
 */
import { isPlainObject } from "../deep.mjs";
import { SLOT_SIZES } from "./layout.mjs";

export const ART_FILLS = Object.freeze(["fit", "fill", "diagonal"]);
export const ART_DEFAULT_FILL = "diagonal";
export const ADJ_DEFAULT = Object.freeze({ x: 0, y: 0, zoom: 1, rot: 0 });
const num = (v, lo, hi) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;

export function validateEquipArt(art, err) {
  if (art === undefined || art === null) return;
  if (!isPlainObject(art)) return err("equipArt", "object or none");
  if (art.fill !== undefined && !ART_FILLS.includes(art.fill)) err("equipArt.fill", "fit, fill or diagonal");
  if (art.sizes !== undefined) {
    if (!isPlainObject(art.sizes)) return err("equipArt.sizes", "object");
    for (const [size, a] of Object.entries(art.sizes)) {
      const f = `equipArt.sizes.${size}`;
      if (!(size in SLOT_SIZES)) { err(f, "unknown slot size"); continue; }
      if (!isPlainObject(a) || !num(a.x, -100, 100) || !num(a.y, -100, 100) || !num(a.zoom, 0.25, 4) || !num(a.rot, -180, 180)) err(f, "x, y -100..100 %, zoom 0.25..4, turn -180..180°");
    }
  }
}

/**
 * The fill and adjustment for one slot size: the item's own choice, else the world default. The world's "diagonal"
 * only turns pictures that are drawn diagonally (weapons, rods, wands: `weaponLike`); upright ones (armour,
 * shields, potions) fit instead. An item that picks "diagonal" itself always gets it.
 */
export function slotArtOf(equipArt, size, worldFill = ART_DEFAULT_FILL, { weaponLike = true } = {}) {
  const world = ART_FILLS.includes(worldFill) ? worldFill : ART_DEFAULT_FILL;
  const fill = ART_FILLS.includes(equipArt?.fill) ? equipArt.fill : (world === "diagonal" && !weaponLike ? "fit" : world);
  return { fill, adj: { ...ADJ_DEFAULT, ...(equipArt?.sizes?.[size] ?? {}) } };
}

/**
 * Placement of a square picture in a w × h slot (cells), as % of the slot plus a turn and a zoom.
 * - fit: the whole picture, as big as fits (92 %).
 * - fill: covers the slot (the slot clips the overflow).
 * - diagonal: square slots as fit; otherwise turned so the diagonal picture runs along the long side
 *   (tall: -45°, wide: +45°) and scaled so that diagonal spans it.
 */
export function slotArtPlacement(fill, adj, w, h) {
  let side;
  let turn = 0;
  if (fill === "fill") side = Math.max(w, h);
  else if (fill === "diagonal" && w !== h) { side = (Math.max(w, h) / Math.SQRT2) * 1.02; turn = h > w ? -45 : 45; }
  else side = Math.min(w, h) * 0.92;
  const a = { ...ADJ_DEFAULT, ...(adj ?? {}) };
  return {
    width: round((side / w) * 100), height: round((side / h) * 100),
    left: round(50 + a.x), top: round(50 + a.y),
    rot: round(turn + a.rot), zoom: a.zoom
  };
}

/** Inline style for the picture element (absolutely placed, centred by translate). */
export function slotArtStyle(fill, adj, w, h) {
  const p = slotArtPlacement(fill, adj, w, h);
  return `left: ${p.left}%; top: ${p.top}%; width: ${p.width}%; height: ${p.height}%; transform: rotate(${p.rot}deg) scale(${p.zoom})`;
}

const round = (v) => Math.round(v * 100) / 100;
