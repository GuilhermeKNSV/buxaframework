/**
 * Small copies of whole maps for the teleport picker (owner 2026-12-15: "zone teleport configuration lags so much it
 * kills foundry"). The picker showed every map's full background (10 000+ px webps, ~300 MB each once decoded) as its
 * pictures and redrew them on every click. Now each map is shrunk once to EDGE px, one at a time, and kept for the
 * session; until it is ready the picker shows no picture.
 */
const EDGE = 640;
const kept = new Map();
const failed = new Set();
const waiting = [];
let busy = false;

async function shrink(env, path) {
  const res = await env.fetch(path, { credentials: "same-origin" });
  if (!res.ok) throw new Error(String(res.status));
  const blob = await res.blob();
  // Decoded straight to the small size where the browser can (it never keeps the full picture).
  const bmp = await env.createImageBitmap(blob, { resizeWidth: EDGE, resizeQuality: "medium" });
  try {
    const canvas = env.document.createElement("canvas");
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    canvas.getContext("2d").drawImage(bmp, 0, 0);
    const out = await new Promise((done) => canvas.toBlob(done, "image/webp", 0.8));
    return out ? env.URL.createObjectURL(out) : null;
  } finally { bmp.close?.(); }
}

function pump(env) {
  if (busy || !waiting.length) return;
  const { path, done } = waiting.shift();
  busy = true;
  shrink(env, path)
    .then((url) => { if (url) kept.set(path, url); else failed.add(path); })
    .catch(() => failed.add(path))
    .finally(() => { busy = false; done(); pump(env); });
}

/** The small copy of a map if made already, else "" (and it is made; ready() runs when it is). */
export function mapPreview(env, path, ready = () => {}) {
  if (!path || failed.has(path)) return "";
  if (/\.(svg|gif)(\?|$)/i.test(path) || /^(data|blob):/i.test(path)) return path;
  const url = kept.get(path);
  if (url) return url;
  if (!waiting.some((w) => w.path === path)) waiting.push({ path, done: () => ready() });
  pump(env);
  return "";
}
