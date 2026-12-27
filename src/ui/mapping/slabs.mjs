import { lying } from "../../core/mapping/trapdoors.mjs";
import { readMapFlag } from "../../core/mapping/build.mjs";
import { levelsOf, slabCrop } from "../../core/mapping/levels.mjs";

/**
 * The small floor pictures of the tower. Each picture file is decoded once, small and off the main thread; a slab is painted
 * again only when its own pictures or walls changed.
 */
const PX = 256;
export function createSlabs({ env }) {
  const files = new Map(), slabs = new Map();
  let gone = false;
  /** One picture's part [x, y, w, h] (0 to 1) as a small bitmap. */
  function bitmap(src, part, width) {
    const key = `${src}|${part.map((v) => v.toFixed(4)).join()}|${width}`;
    if (!files.has(key)) files.set(key, (async () => {
      const blob = await (await env.fetch(src)).blob();
      const full = await env.createImageBitmap(blob);
      const [x, y, w, h] = [part[0] * full.width, part[1] * full.height, part[2] * full.width, part[3] * full.height].map(Math.round);
      const out = await env.createImageBitmap(full, x, y, Math.max(1, w), Math.max(1, h), { resizeWidth: width, resizeHeight: Math.max(1, Math.round((width * h) / Math.max(1, w))), resizeQuality: "medium" });
      full.close();
      return out;
    })().catch(() => null));
    return files.get(key);
  }

  async function paint(canvas, crop, pics, walls) {
    const k = PX / crop.s, parts = [];
    for (const p of pics) {
      const x = Math.max(p.x, crop.x), y = Math.max(p.y, crop.y), r = Math.min(p.x + p.w, crop.x + crop.s), b = Math.min(p.y + p.h, crop.y + crop.s);
      if (r <= x || b <= y) continue;
      const img = await bitmap(p.src, [(x - p.x) / p.w, (y - p.y) / p.h, (r - x) / p.w, (b - y) / p.h], Math.max(1, Math.ceil((r - x) * k)));
      if (img) parts.push([img, (x - crop.x) * k, (y - crop.y) * k, (r - x) * k, (b - y) * k]);
    }
    if (gone) return; // closed while the pictures were loading
    const c = canvas.getContext("2d");
    c.clearRect(0, 0, PX, PX);
    for (const p of parts) c.drawImage(...p);
    c.lineWidth = 3;
    c.strokeStyle = env.getComputedStyle(canvas).getPropertyValue("--slab-wall") || "#fff";
    c.beginPath();
    for (const w of walls) { c.moveTo((w[0] - crop.x) * k, (w[1] - crop.y) * k); c.lineTo((w[2] - crop.x) * k, (w[3] - crop.y) * k); }
    c.stroke();
  }

  /** → Map(levelId → canvas element), always the same element for the same floor. */
  function update(scene, map) {
    const s = scene._source, levels = levelsOf(s, map), pics = {}, boxes = {};
    for (const t of s.tiles) { const f = readMapFlag(t); if ((f?.kind === "picture" || (f?.kind === "lid" && t.alpha > 0)) && t.texture.src) (pics[f.levelId] ??= []).push({ src: t.texture.src, ...lying(t), w: t.width, h: t.height }); }
    for (const l of levels) {
      if (!pics[l.id] && l.source.background?.src) pics[l.id] = [{ src: l.source.background.src, x: 0, y: 0, w: scene.width, h: scene.height }];
      const p = pics[l.id];
      if (p) { const x = Math.min(...p.map((q) => q.x)), y = Math.min(...p.map((q) => q.y)); boxes[l.id] = { x, y, w: Math.max(...p.map((q) => q.x + q.w)) - x, h: Math.max(...p.map((q) => q.y + q.h)) - y }; }
    }
    const crops = slabCrop(levels, boxes, map), out = new Map();
    for (const l of levels) {
      let slab = slabs.get(l.id);
      if (!slab) { const el = env.document.createElement("canvas"); el.width = el.height = PX; slabs.set(l.id, slab = { el, key: "" }); }
      // Walls only where there is no picture of them: on a hand-made floor.
      const walls = pics[l.id] ? [] : s.walls.filter((w) => w.levels.includes(l.id) && readMapFlag(w)?.kind !== "edge").map((w) => w.c);
      const key = JSON.stringify([crops[l.id], pics[l.id], walls]);
      if (key !== slab.key) { slab.key = key; paint(slab.el, crops[l.id], pics[l.id] ?? [], walls); }
      out.set(l.id, slab.el);
    }
    return out;
  }
  return { update, async clear() { gone = true; const all = [...files.values()]; files.clear(); slabs.clear(); for (const b of await Promise.all(all)) b?.close(); } };
}
