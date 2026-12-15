import { stampGeometry, placeImage, readPop, hasPop, POP_SCALE, stampColors, isPictureBorder, borderPicture, NATURAL, TOKEN_PX, FACE_PX } from "../../core/tokens/stamp.mjs";
import { ringSvg, backSvg, svgUrl } from "../../core/tokens/rings.mjs";

/**
 * Draws a stamp on a canvas (owner 2026-12-12): background, the picture in its round window, then the ring (one of
 * Buxa's own, recoloured, or a custom border picture). The face is the same picture without the ring, square: the
 * sheet shows it round.
 */
const cache = new Map();

/** A picture, loaded once. Pictures from another site are asked for without cookies so the canvas can be saved. */
export function loadImage(doc, src) {
  if (!src) return Promise.resolve(null);
  if (cache.has(src)) return cache.get(src);
  const p = new Promise((resolve) => {
    const img = new (doc.defaultView.Image)();
    if (/^https?:/i.test(src)) img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => { cache.delete(src); resolve(null); };
    img.src = src;
  });
  cache.set(src, p);
  if (cache.size > 80) cache.delete(cache.keys().next().value);
  return p;
}

/**
 * A picture ring (RollAdvantage's Token Stamp borders) drawn px wide: its own metal, or in a colour. In a colour every
 * pixel is the colour itself, darkened by the metal's shade (owner 2026-12-12: the ring must show the hex, not a
 * pastel). Each ring is first brightened so its average shade reaches TINT_LIGHT: dark metals (Bronze, Steel) then
 * show the colour as clearly as the pale ones. → a canvas, or null when the file did not load.
 */
const TINT_LIGHT = 0.9;
export async function pictureRing(doc, id, { color = NATURAL, opacity = 100, px = TOKEN_PX } = {}) {
  const img = await loadImage(doc, borderPicture(id));
  if (!img) return null;
  const c = doc.createElement("canvas");
  c.width = c.height = px;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, px, px);
  const tint = color && color !== NATURAL;
  if (!tint && opacity >= 100) return c;
  const data = ctx.getImageData(0, 0, px, px);
  const d = data.data;
  const rgb = tint ? [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16)) : null;
  let lift = 1;
  if (tint) {
    let sum = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { sum += lumOf(d, i); n += 1; }
    lift = n ? Math.max(1, TINT_LIGHT / (sum / n)) : 1;
  }
  for (let i = 0; i < d.length; i += 4) {
    if (tint) {
      const l = Math.min(1, lumOf(d, i) * lift);
      d[i] = rgb[0] * l; d[i + 1] = rgb[1] * l; d[i + 2] = rgb[2] * l;
    }
    d[i + 3] *= opacity / 100;
  }
  ctx.putImageData(data, 0, 0);
  return c;
}
const lumOf = (d, i) => (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;

/** Everything a drawing needs, loaded: { img, ring, back, custom }. */
export async function stampLayers(doc, { stamp, group, img = null, size = TOKEN_PX }) {
  const { color, bgColor } = stampColors(stamp, group);
  const custom = stamp.border === "custom" && stamp.borderImg;
  const [pic, ring, back, border] = await Promise.all([
    img ?? loadImage(doc, stamp.src),
    isPictureBorder(stamp.border) ? pictureRing(doc, stamp.border, { color, opacity: stamp.opacity, px: size })
      : loadImage(doc, svgUrl(ringSvg(custom ? "none" : stamp.border, { color, opacity: stamp.opacity, px: size, id: "c" }))),
    loadImage(doc, svgUrl(backSvg(stamp.bg, { color: bgColor, opacity: stamp.bgOpacity, px: size, id: "c" }))),
    custom ? loadImage(doc, stamp.borderImg) : null
  ]);
  return { img: pic, ring, back, custom: border };
}

/**
 * Draw a token (face: false) or its face (face: true) on a canvas. layers from stampLayers. outline: the stamper
 * shows the pop-out shape while it is being drawn (never saved).
 */
export function drawStamp(canvas, stamp, layers, { face = false, outline = false, room = hasPop(stamp), ghost = false } = {}) {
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
  if (layers.ring) ctx.drawImage(layers.ring, 0, 0, TOKEN_PX, TOKEN_PX);
  if (layers.custom) ctx.drawImage(layers.custom, 0, 0, TOKEN_PX, TOKEN_PX);
  // Owner 2026-12-13: the popped-out part of the picture comes over the ring, and may reach past it.
  const pop = readPop(stamp.pop);
  if (place && pop.length) {
    const mask = popMask(canvas, ctx.getTransform(), place, pop);
    const tint = outline ? copyOf(mask) : null;
    const mc = mask.getContext("2d");
    mc.globalCompositeOperation = "source-in";
    mc.setTransform(ctx.getTransform());
    mc.translate(place.cx, place.cy);
    mc.rotate(place.rot);
    mc.drawImage(layers.img, -place.w / 2, -place.h / 2, place.w, place.h);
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

/** The marks' path on the picture (ctx already in token space). */
function trace(ctx, place, pts) {
  ctx.translate(place.cx, place.cy);
  ctx.rotate(place.rot);
  ctx.beginPath();
  pts.forEach(([u, v], i) => ctx[i ? "lineTo" : "moveTo"](u * place.w - place.w / 2, v * place.h - place.h / 2));
}

/** What pops out, as a mask the size of the canvas: shapes and pen strokes add, eraser strokes take away, in order. */
function popMask(canvas, transform, place, pop) {
  const m = canvas.ownerDocument.createElement("canvas");
  m.width = canvas.width;
  m.height = canvas.height;
  const c = m.getContext("2d");
  c.lineCap = "round";
  c.lineJoin = "round";
  for (const mark of pop) {
    c.save();
    c.setTransform(transform);
    c.globalCompositeOperation = mark.k === "erase" ? "destination-out" : "source-over";
    c.fillStyle = c.strokeStyle = "#000";
    trace(c, place, mark.pts);
    if (mark.k === "shape") { c.closePath(); c.fill(); }
    else {
      const w = Math.max(0.5, mark.w * place.w);
      if (mark.pts.length === 1) { const [u, v] = mark.pts[0]; c.beginPath(); c.arc(u * place.w - place.w / 2, v * place.h - place.h / 2, w / 2, 0, Math.PI * 2); c.fill(); }
      else { c.lineWidth = w; c.stroke(); }
    }
    c.restore();
  }
  return m;
}
const copyOf = (src) => { const c = src.ownerDocument.createElement("canvas"); c.width = src.width; c.height = src.height; c.getContext("2d").drawImage(src, 0, 0); return c; };

/** The two PNGs to save → { token, face } Blobs. Throws "tainted" when a picture from another site blocks saving. */
export async function exportStamp(doc, stamp, group) {
  const layers = await stampLayers(doc, { stamp, group });
  if (!layers.img) throw new Error("no-picture");
  const make = (px, face) => {
    const c = doc.createElement("canvas");
    c.width = px;
    c.height = px;
    drawStamp(c, stamp, layers, { face });
    return new Promise((resolve, reject) => {
      try { c.toBlob((b) => (b ? resolve(b) : reject(new Error("tainted"))), "image/png"); } catch { reject(new Error("tainted")); }
    });
  };
  return { token: await make(hasPop(stamp) ? Math.round(TOKEN_PX * POP_SCALE) : TOKEN_PX, false), face: await make(FACE_PX, true), pop: hasPop(stamp) };
}
