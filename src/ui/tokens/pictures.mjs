import { borderPicture, NATURAL, TOKEN_PX } from "../../core/tokens/stamp.mjs";

/** The pictures a token is drawn from: loading them, and the picture rings in their own metal or a colour. */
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
