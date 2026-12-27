import { contentRect, cutPlan, memoryOf, outlines, solidPieces } from "../core/mapping/pictures.mjs";

/**
 * Pictures of an imported map (plan step 3): decode, find what is drawn, cut, encode and upload. Never resized. A picture
 * that needs no cutting is uploaded byte for byte; cut pieces are encoded without loss, unless one would be huge.
 */
export const MAP_DIR = "buxa-maps";
const MASK = 1024;
const TOO_HEAVY = 16 * 1024 * 1024;
const TYPES = [["/9j/", "image/jpeg", "jpg"], ["iVBOR", "image/png", "png"], ["UklGR", "image/webp", "webp"]];

/** Data URL or bare base64 → { mime, ext, b64 }; an ordinary path → { path }; anything else → null. */
export function pictureSource(text) {
  const m = /^data:(image\/[a-z+]+);base64,/i.exec(text.slice(0, 64));
  const b64 = m ? text.slice(m[0].length) : text;
  const t = TYPES.find(([head]) => b64.startsWith(head));
  if (t) return { mime: t[1], ext: t[2], b64 };
  return m || text.length > 2048 ? null : { path: text };
}

export function createMapPictures({ env }) {
  const FP = () => env.foundry.applications.apps.FilePicker.implementation;
  const made = new Set();

  async function ensure(dir) {
    if (made.has(dir)) return;
    try { await FP().browse("data", dir); } catch { await FP().createDirectory("data", dir, {}); }
    made.add(dir);
  }
  async function folder(id) {
    const base = `worlds/${env.game.world.id}/${MAP_DIR}`;
    await ensure(base);
    await ensure(`${base}/${id}`);
    return `${base}/${id}`;
  }
  async function put(dir, name, blob) {
    const res = await FP().upload("data", dir, new env.File([blob], name, { type: blob.type }), {}, { notify: false });
    if (typeof res?.path !== "string") throw new Error(`upload failed: ${name}`);
    return res.path;
  }

  function maskOf(bmp, solidAt) {
    const cell = Math.max(1, Math.ceil(Math.max(bmp.width, bmp.height) / MASK));
    const w = Math.ceil(bmp.width / cell), h = Math.ceil(bmp.height / cell);
    const g = new env.OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
    g.imageSmoothingQuality = "medium";
    g.drawImage(bmp, 0, 0, bmp.width / cell, bmp.height / cell);
    const px = g.getImageData(0, 0, w, h).data;
    const of = (min) => { const on = new Uint8Array(w * h); for (let i = 0; i < on.length; i += 1) on[i] = px[i * 4 + 3] > min ? 1 : 0; return { w, h, cell, on }; };
    return { any: of(4), solid: of(solidAt) };
  }

  async function encode(bmp, p) {
    const c = new env.OffscreenCanvas(p.width, p.height);
    c.getContext("2d").drawImage(bmp, -p.x, -p.y);
    // Quality 1 is lossless WebP in Chromium.
    const blob = await c.convertToBlob({ type: "image/webp", quality: 1 });
    return blob.size <= TOO_HEAVY ? { blob, lossless: true } : { blob: await c.convertToBlob({ type: "image/webp", quality: 0.97 }), lossless: false };
  }

  /**
   * One level's picture → { pieces: [{ x, y, width, height, src }], outline, whole, lossless, memory, from: { width, height } }.
   * size: the map's own size; a picture drawn at another resolution is shown at the map's size, with all its pixels.
   */
  async function level(text, { dir, name, size }) {
    const s = pictureSource(text);
    if (!s) throw new Error(`unreadable picture: ${name}`);
    const blob = s.path ? await (await env.fetch(s.path)).blob() : await (await env.fetch(`data:${s.mime};base64,${s.b64}`)).blob();
    const bmp = await env.createImageBitmap(blob);
    try {
      const from = { width: bmp.width, height: bmp.height };
      const sx = from.width / size.width, sy = from.height / size.height;
      const mask = maskOf(bmp, 127);
      const cut = cutPlan(blob.type === "image/jpeg" ? { x: 0, y: 0, ...from } : contentRect(mask.any, from.width, from.height), from.width, from.height);
      const pieces = cut.whole ? cut.pieces : solidPieces(cut.pieces, mask.any);
      let lossless = true;
      const store = async (p, i) => {
        let src = s.path;
        if (cut.whole && !s.path) src = await put(dir, `${name}.${s.ext}`, blob);
        else if (!cut.whole) { const e = await encode(bmp, p); lossless &&= e.lossless; src = await put(dir, `${name}-${i + 1}.webp`, e.blob); }
        const x = Math.round(p.x / sx), y = Math.round(p.y / sy);
        return { x, y, width: Math.round((p.x + p.width) / sx) - x, height: Math.round((p.y + p.height) / sy) - y, src };
      };
      // Three at a time: faster, without holding a whole map of pieces in memory.
      const stored = [];
      for (let i = 0; i < pieces.length; i += 3) stored.push(...await Promise.all(pieces.slice(i, i + 3).map((p, k) => store(p, i + k))));
      const outline = outlines(mask.solid).map((o) => ({ hole: o.hole, points: o.points.map((v, i) => Math.min(i % 2 ? size.height : size.width, Math.round(v / (i % 2 ? sy : sx)))) }));
      return { pieces: stored, outline, whole: cut.whole, lossless, memory: memoryOf(pieces), from };
    } finally { bmp.close(); }
  }

  /** The outline of a stored picture, as parts (0 to 1) of its width and height. A jpeg, or one that cannot be read, is a full rectangle. */
  const known = new Map();
  function outlineOf(src) {
    if (!known.has(src)) known.set(src, (async () => {
      const full = [{ hole: false, points: [0, 0, 1, 0, 1, 1, 0, 1] }];
      let bmp;
      try { bmp = await env.createImageBitmap(await (await env.fetch(src)).blob()); } catch { return full; }
      const list = outlines(maskOf(bmp, 127).solid).map((o) => ({ hole: o.hole, points: o.points.map((v, i) => Math.min(1, v / (i % 2 ? bmp.height : bmp.width))) }));
      bmp.close();
      return list;
    })());
    return known.get(src);
  }

  /** A small picture for the Scenes list: the ground level without its empty edge. stored: what level() returned for it. */
  async function thumb(text, dir, stored, size) {
    const s = pictureSource(text);
    const blob = await (await env.fetch(s.path ?? `data:${s.mime};base64,${s.b64}`)).blob();
    const kx = stored.from.width / size.width, ky = stored.from.height / size.height;
    const x = Math.min(...stored.pieces.map((p) => p.x)), y = Math.min(...stored.pieces.map((p) => p.y));
    const w = Math.max(...stored.pieces.map((p) => p.x + p.width)) - x, h = Math.max(...stored.pieces.map((p) => p.y + p.height)) - y;
    const bmp = await env.createImageBitmap(blob, Math.round(x * kx), Math.round(y * ky), Math.round(w * kx), Math.round(h * ky), { resizeWidth: 480, resizeHeight: Math.max(1, Math.round((480 * h) / w)), resizeQuality: "high" });
    const c = new env.OffscreenCanvas(bmp.width, bmp.height);
    c.getContext("2d").drawImage(bmp, 0, 0);
    bmp.close();
    return put(dir, "thumb.webp", await c.convertToBlob({ type: "image/webp", quality: 0.85 }));
  }

  // Trapdoors ---------------------------------------------------------------------------------------------------------
  const outline = (g, points) => { g.beginPath(); for (let i = 0; i < points.length; i += 2) g.lineTo(points[i], points[i + 1]); g.closePath(); };
  const open = async (src) => env.createImageBitmap(await (await env.fetch(src)).blob());
  async function keep(canvas) {
    const lossless = await canvas.convertToBlob({ type: "image/webp", quality: 1 });
    const blob = lossless.size <= TOO_HEAVY ? lossless : await canvas.convertToBlob({ type: "image/webp", quality: 0.97 });
    return put(await folder("trapdoors"), `${env.foundry.utils.randomID()}.webp`, blob);
  }
  /** A stored picture with openings in it, at its own resolution. tile: where it lies on the map. */
  async function hole({ src, tile, holes }) {
    const bmp = await open(src), c = new env.OffscreenCanvas(bmp.width, bmp.height), g = c.getContext("2d");
    g.drawImage(bmp, 0, 0);
    g.setTransform(bmp.width / tile.width, 0, 0, bmp.height / tile.height, -tile.x * (bmp.width / tile.width), -tile.y * (bmp.height / tile.height));
    bmp.close();
    g.globalCompositeOperation = "destination-out";
    for (const points of holes) { outline(g, points); g.fill(); }
    return keep(c);
  }
  /** The piece that was cut out. It reaches a little over the edge, where it is the same picture: no seam shows. */
  async function lid({ tiles, points, box }) {
    let c = null, g = null;
    for (const t of tiles) {
      const bmp = await open(t.src), k = bmp.width / t.width;
      if (!c) { c = new env.OffscreenCanvas(Math.round(box.width * k), Math.round(box.height * k)); g = c.getContext("2d"); g.scale(c.width / box.width, c.height / box.height); g.translate(-box.x, -box.y); }
      g.drawImage(bmp, t.x, t.y, t.width, t.height);
      bmp.close();
    }
    const mask = new env.OffscreenCanvas(c.width, c.height), m = mask.getContext("2d");
    m.scale(c.width / box.width, c.height / box.height);
    m.translate(-box.x, -box.y);
    m.lineWidth = 4;
    m.lineJoin = "round";
    outline(m, points);
    m.fill();
    m.stroke();
    g.resetTransform();
    g.globalCompositeOperation = "destination-in";
    g.drawImage(mask, 0, 0);
    return keep(c);
  }

  return { folder, level, outlineOf, thumb, hole, lid };
}
