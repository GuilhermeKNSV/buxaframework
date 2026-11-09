import { SLOT_SIZES } from "../../core/equipment/layout.mjs";
import { slotArtOf, slotArtStyle } from "../../core/equipment/art.mjs";

export const ART_THUMB_CELL = 24;
export const ART_BIG_CELL = 64;

/**
 * Equip art editor view (equipment R26, R36, R37; design m5/ArtEditor). Pure.
 * s: { name, img, equipArt (draft), size (selected), worldFill, weaponLike }
 */
export function buildArtEditorView(s, { localize: L, format: F }) {
  const art = s.equipArt ?? {};
  const placed = (size, cell) => {
    const [w, h] = SLOT_SIZES[size];
    const { fill, adj } = slotArtOf(art, size, s.worldFill, { weaponLike: s.weaponLike });
    return { w: w * cell, h: h * cell, style: slotArtStyle(fill, adj, w, h), adj };
  };
  const big = placed(s.size, ART_BIG_CELL);
  const [bw, bh] = SLOT_SIZES[s.size];
  return {
    title: F("BUXA.EqArt.Title", { name: s.name }),
    color: s.color ?? "var(--bxf-accent)",
    fade: s.fade !== false,
    img: s.img,
    thumbs: Object.keys(SLOT_SIZES).map((size) => ({
      size, label: L(`BUXA.EqD.Size.${size}`), on: size === s.size, adjusted: Boolean(art.sizes?.[size]), ...placed(size, ART_THUMB_CELL)
    })),
    big: { ...big, size: s.size, sizeText: `${L(`BUXA.EqD.Size.${s.size}`)} · ${bw}×${bh}` },
    zoom: Math.round(big.adj.zoom * 100),
    rot: Math.round(big.adj.rot),
    x: Math.round(big.adj.x),
    y: Math.round(big.adj.y),
    adjusted: Boolean(art.sizes?.[s.size]),
    anyAdjusted: Boolean(art.sizes && Object.keys(art.sizes).length)
  };
}
