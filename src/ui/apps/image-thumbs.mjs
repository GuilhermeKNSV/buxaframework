/**
 * Small thumbnails for the Image Library (owner 2026-12-05: "very laggy, images take too much to load").
 * Tiles used to show each picture at full size: a page of 200 tokens and maps meant decoding hundreds of large
 * files on every redraw. Now a tile asks for a thumbnail when it scrolls into view; a few are made at a time
 * (fetch → createImageBitmap resized → WebP blob URL) and kept for the session, so redraws, pages and going back
 * to a folder show them at once. Anything that cannot be shrunk (SVG, animated, other hosts) uses the file itself.
 */
const MAX_KEPT = 4000;
const AT_ONCE = 6;
const EDGE = 192;
const kept = new Map();
const failed = new Set();

const direct = (path) => /\.(svg|gif|webm|mp4|apng)(\?|$)/i.test(path) || /^(data|blob):/i.test(path);

/** The thumbnail made already (or the file itself when it is never shrunk), else null. */
export function thumbOf(path) {
  if (direct(path) || failed.has(path)) return path;
  return kept.get(path) ?? null;
}

function keep(env, path, url) {
  kept.set(path, url);
  if (kept.size > MAX_KEPT) {
    const [old, oldUrl] = kept.entries().next().value;
    kept.delete(old);
    env.URL.revokeObjectURL(oldUrl);
  }
}

async function make(env, path) {
  const res = await env.fetch(path, { credentials: "same-origin" });
  if (!res.ok) throw new Error(String(res.status));
  const bmp = await env.createImageBitmap(await res.blob());
  try {
    const scale = Math.min(1, EDGE / Math.max(bmp.width, bmp.height));
    // Small files are kept as they are: shrinking them saves nothing.
    if (scale === 1) return null;
    const w = Math.max(1, Math.round(bmp.width * scale));
    const h = Math.max(1, Math.round(bmp.height * scale));
    const canvas = env.document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext("2d");
    g.imageSmoothingQuality = "high";
    g.drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise((done) => canvas.toBlob(done, "image/webp", 0.82));
    return blob ? env.URL.createObjectURL(blob) : null;
  } finally { bmp.close?.(); }
}

/**
 * Wires the pictures under root: each <img data-lib-src> gets its thumbnail now if made already, else when it comes
 * near the visible area of box. Returns stop() (call before the next redraw).
 */
export function watchThumbs(env, root, box = root) {
  const imgs = [...(root?.querySelectorAll("img[data-lib-src]") ?? [])];
  const queue = [];
  let running = 0;
  let stopped = false;
  const show = (img, src) => { if (img.getAttribute("src") !== src) img.src = src; };
  const pump = () => {
    while (!stopped && running < AT_ONCE && queue.length) {
      const img = queue.shift();
      if (!img.isConnected) continue;
      const path = img.dataset.libSrc;
      const ready = thumbOf(path);
      if (ready) { show(img, ready); continue; }
      running++;
      make(env, path)
        .then((url) => { if (url) keep(env, path, url); else failed.add(path); })
        .catch(() => failed.add(path))
        .finally(() => {
          running--;
          // Every tile on the page showing this picture (a folder peek and its tile) gets it.
          if (!stopped) for (const el of root.querySelectorAll("img[data-lib-src]")) if (el.dataset.libSrc === path) show(el, thumbOf(path));
          pump();
        });
    }
  };
  const later = [];
  for (const img of imgs) {
    const ready = thumbOf(img.dataset.libSrc);
    if (ready) show(img, ready); else later.push(img);
  }
  if (!later.length) return () => { stopped = true; };
  if (typeof env.IntersectionObserver === "undefined") {
    for (const img of later) show(img, img.dataset.libSrc);
    return () => { stopped = true; };
  }
  const seen = new env.IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      seen.unobserve(e.target);
      queue.push(e.target);
    }
    pump();
  }, { root: box, rootMargin: "400px 0px" });
  for (const img of later) seen.observe(img);
  return () => { stopped = true; seen.disconnect(); queue.length = 0; };
}

/** Two folder listings with the same folders and files (the fresh read changed nothing). */
export const sameListing = (a, b) => Boolean(a && b) && a.dirs.length === b.dirs.length && a.files.length === b.files.length
  && a.dirs.every((d, i) => d === b.dirs[i]) && a.files.every((f, i) => f === b.files[i]);

/** Calls more() once when the end marker of the grid nears the visible area. Returns the observer (or null). */
export function watchEnd(env, el, more) {
  const end = el?.querySelector("[data-lib-end]");
  const box = el?.querySelector(".bxf-lib__main");
  if (!end || !box || typeof env.IntersectionObserver === "undefined") return null;
  const watch = new env.IntersectionObserver((seen) => {
    if (!seen.some((x) => x.isIntersecting)) return;
    watch.disconnect();
    more();
  }, { root: box, rootMargin: "0px 0px 800px 0px" });
  watch.observe(end);
  return watch;
}
