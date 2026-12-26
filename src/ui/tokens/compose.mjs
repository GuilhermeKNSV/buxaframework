import { stampGeometry, placeImage, readPop, needsRoom, isGrand, POP_SCALE, stampColors, isPictureBorder, TOKEN_PX, FACE_PX } from "../../core/tokens/stamp.mjs";
import { ringSvg, backSvg, svgUrl } from "../../core/tokens/rings.mjs";
import { loadImage, pictureRing } from "./pictures.mjs";
import { trace, copyOf, popMask, popped } from "./pop-mask.mjs";
import { isAnimated } from "../../core/rarity.mjs";
import { rarityRing } from "./rarity-ring.mjs";

/**
 * Draws a stamp on a canvas (owner 2026-12-12): background, the picture in its round window, then the ring (one of
 * Buxa's own, recoloured, or a custom border picture). The face is the same picture without the ring, square: the
 * sheet shows it round.
 */
/**
 * Everything a drawing needs, loaded: { img, ring, wide, back, custom, live }. wide: the ring's picture has the room of
 * a pop-out around it (a grand border). live: a rarity's ring, to be painted again and again (ui/tokens/rarity-ring);
 * its canvas is then the ring.
 */
export async function stampLayers(doc, { stamp, group, img = null, size = TOKEN_PX }) {
  const { color, bgColor } = stampColors(stamp, group);
  const custom = stamp.border === "custom" && stamp.borderImg;
  const wide = isGrand(stamp.border);
  const px = wide ? Math.round(size * POP_SCALE) : size;
  const pic = img ?? await loadImage(doc, stamp.src);
  const live = isAnimated(stamp.rarity) ? await rarityRing(doc, stamp, { px: size }) : null;
  const [ring, back, border] = await Promise.all([
    isPictureBorder(stamp.border) && !live ? pictureRing(doc, stamp.border, { color, opacity: stamp.opacity, px: size })
      : loadImage(doc, svgUrl(ringSvg(custom || live ? "none" : stamp.border, { color, opacity: stamp.opacity, px, id: "c", room: wide }))),
    loadImage(doc, svgUrl(backSvg(stamp.bg, { color: bgColor, opacity: stamp.bgOpacity, px: size, id: "c" }))),
    custom && !live ? loadImage(doc, stamp.borderImg) : null
  ]);
  return { img: pic, ring, wide, back, custom: border, live };
}

/**
 * Draw a token (face: false) or its face (face: true) on a canvas. layers from stampLayers. outline: the stamper
 * shows the pop-out shape while it is being drawn (never saved).
 */
export function drawStamp(canvas, stamp, layers, { face = false, outline = false, room = needsRoom(stamp), ghost = false } = {}) {
  const ctx = canvas.getContext("2d");
  const out = canvas.width;
  const g = stampGeometry(TOKEN_PX, stamp.border);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, out, out);
  ctx.imageSmoothingQuality = "high";
  // Token space is TOKEN_PX wide; a face shows only the round window, filling its square.
  // A token with a pop-out leaves room around its ring for the popped part (POP_SCALE).
  const k = face ? out / (2 * g.inner) : out / (TOKEN_PX * (room ? POP_SCALE : 1));
  ctx.setTransform(k, 0, 0, k, out / 2 - (TOKEN_PX / 2) * k, out / 2 - (TOKEN_PX / 2) * k);
  const round = (r) => { ctx.beginPath(); ctx.arc(TOKEN_PX / 2, TOKEN_PX / 2, r, 0, Math.PI * 2); ctx.clip(); };
  const place = layers.img ? placeImage(stamp, layers.img.naturalWidth || layers.img.width, layers.img.naturalHeight || layers.img.height, TOKEN_PX) : null;
  // Show all (owner 2026-12-13, stamper only): the whole picture in grey behind, so what the token leaves out shows.
  if (ghost && place && !face) {
    ctx.save();
    ctx.translate(place.cx, place.cy);
    ctx.rotate(place.rot);
    ctx.filter = "grayscale(1) brightness(0.7)";
    ctx.drawImage(layers.img, -place.w / 2, -place.h / 2, place.w, place.h);
    ctx.restore();
  }
  ctx.save();
  // The background reaches under the ring (no gap), but never past a token without one.
  if (!face) round(stamp.border === "none" ? g.inner : g.r - g.ring / 2);
  // (For a face the token's square, scaled up, already covers the whole canvas.)
  if (layers.back) ctx.drawImage(layers.back, 0, 0, TOKEN_PX, TOKEN_PX);
  if (!face) round(g.inner);
  if (layers.img) {
    const p = placeImage(stamp, layers.img.naturalWidth || layers.img.width, layers.img.naturalHeight || layers.img.height, TOKEN_PX);
    ctx.translate(p.cx, p.cy);
    ctx.rotate(p.rot);
    ctx.drawImage(layers.img, -p.w / 2, -p.h / 2, p.w, p.h);
  }
  ctx.restore();
  if (face) return canvas;
  const spread = (pic, wide) => { const m = wide ? (TOKEN_PX * (POP_SCALE - 1)) / 2 : 0; ctx.drawImage(pic, -m, -m, TOKEN_PX + 2 * m, TOKEN_PX + 2 * m); };
  if (layers.ring) spread(layers.ring, layers.wide);
  if (layers.live) spread(layers.live.canvas, true);
  if (layers.custom) ctx.drawImage(layers.custom, 0, 0, TOKEN_PX, TOKEN_PX);
  // Owner 2026-12-13: the popped-out part of the picture comes over the ring, and may reach past it.
  const pop = readPop(stamp.pop);
  if (place && pop.length) {
    const mask = popMask(canvas, ctx.getTransform(), place, pop);
    const tint = outline ? copyOf(mask) : null;
    popped(canvas, ctx.getTransform(), place, layers.img, pop, mask);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(mask, 0, 0);
    if (tint) {
      // While drawing, what pops out shows with a light gold wash, and each shape with a dashed edge.
      const tc = tint.getContext("2d");
      tc.globalCompositeOperation = "source-in";
      tc.fillStyle = "rgba(255, 216, 138, 0.28)";
      tc.fillRect(0, 0, tint.width, tint.height);
      ctx.drawImage(tint, 0, 0);
    }
    ctx.restore();
    if (outline) for (const m of pop) if (m.k === "shape") {
      ctx.save(); trace(ctx, place, m.pts); ctx.closePath(); ctx.setLineDash([6, 4]); ctx.lineWidth = 2; ctx.strokeStyle = "rgba(255, 216, 138, 0.95)"; ctx.stroke(); ctx.restore();
    }
  }
  return canvas;
}

/** The two PNGs to save → { token, face } Blobs. Throws "tainted" when a picture from another site blocks saving. */
export async function exportStamp(doc, stamp, group) {
  const layers = await stampLayers(doc, { stamp, group });
  if (!layers.img) throw new Error("no-picture");
  // The saved picture holds the rarity's ring as it looks at rest; the map paints the moving one over it.
  layers.live?.paint(null);
  const make = (px, face) => {
    const c = doc.createElement("canvas");
    c.width = px;
    c.height = px;
    drawStamp(c, stamp, layers, { face });
    return new Promise((resolve, reject) => {
      try { c.toBlob((b) => (b ? resolve(b) : reject(new Error("tainted"))), "image/png"); } catch { reject(new Error("tainted")); }
    });
  };
  return { token: await make(needsRoom(stamp) ? Math.round(TOKEN_PX * POP_SCALE) : TOKEN_PX, false), face: await make(FACE_PX, true), pop: needsRoom(stamp) };
}
