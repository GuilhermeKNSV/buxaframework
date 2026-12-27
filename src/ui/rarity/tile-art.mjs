/**
 * How a picture sits on its rarity tile. The frame is drawn again over the picture (an odd-shaped item's picture runs
 * across its inner corners), and a picture with a solid square background melts into the material at its edges
 * instead of looking pasted on. Cut-out pictures are left as they are.
 */
const BAND = 3;
const unread = new Set();
const solid = new Map(); // picture address -> its height for 100 of width when its corners are filled, else 0

/** Paint the outline of a tile: a copy of its picture with everything but the border band taken away. */
export function paintFrame(to, from, cells, w, dpr) {
  if (to.width !== from.width || to.height !== from.height) { to.width = from.width; to.height = from.height; }
  const c = to.getContext("2d");
  c.globalCompositeOperation = "copy";
  c.drawImage(from, 0, 0);
  c.globalCompositeOperation = "destination-in";
  c.lineWidth = BAND * 2 * dpr; c.lineCap = "square";
  c.beginPath();
  if (!cells) c.rect(0, 0, from.width, from.height);
  else {
    const s = (w * dpr) / (Math.max(...cells.map(([x]) => x)) + 1), has = new Set(cells.map((x) => x.join()));
    const line = (a, b, d, e) => { c.moveTo(a * s, b * s); c.lineTo(d * s, e * s); };
    for (const [x, y] of cells) {
      if (!has.has(`${x},${y - 1}`)) line(x, y, x + 1, y);
      if (!has.has(`${x},${y + 1}`)) line(x, y + 1, x + 1, y + 1);
      if (!has.has(`${x - 1},${y}`)) line(x, y, x, y + 1);
      if (!has.has(`${x + 1},${y}`)) line(x + 1, y, x + 1, y + 1);
    }
  }
  c.stroke();
}

/** Its height for 100 of width when at least three corners are opaque; 0 for a cut-out (or a picture we may not read). */
function squareOf(img, doc) {
  const src = img.currentSrc || img.src;
  if (solid.has(src)) return solid.get(src);
  let v = 0;
  try {
    const cv = doc.createElement("canvas");
    cv.width = cv.height = 16;
    const c = cv.getContext("2d", { willReadFrequently: true });
    c.drawImage(img, 0, 0, 16, 16);
    const d = c.getImageData(0, 0, 16, 16).data;
    if ([[1, 1], [14, 1], [1, 14], [14, 14]].filter(([x, y]) => d[(y * 16 + x) * 4 + 3] > 240).length >= 3) v = Math.round((100 * img.naturalHeight) / img.naturalWidth);
  } catch { unread.add(src); /* a picture from another site cannot be read: it stays as it is */ }
  solid.set(src, v);
  return v;
}

/** true: a filled square; false: a cut-out; null: another site's picture, which cannot be read. */
export function isSquarePicture(img, doc) {
  if (!img.naturalWidth) return null;
  const v = squareOf(img, doc);
  return unread.has(img.currentSrc || img.src) ? null : v > 0;
}

export function softenArt(img, doc) {
  if (!img || img.classList.contains("bxf-plain-icon")) return;
  const go = () => {
    const h = img.naturalWidth ? squareOf(img, doc) : 0;
    if (!h) return;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 ${h}"><filter id="f" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3.6"/></filter><rect x="7" y="7" width="86" height="${h - 14}" filter="url(#f)"/></svg>`;
    img.style.webkitMask = img.style.mask = `url("data:image/svg+xml,${encodeURIComponent(svg)}") center / contain no-repeat`;
  };
  if (img.complete) go(); else img.addEventListener("load", go, { once: true });
}
