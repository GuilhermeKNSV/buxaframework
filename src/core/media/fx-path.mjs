/** A media file path an effect may play (scene-items R30): relative, no scheme, no "..", a media extension. Pure. */
const MEDIA = /\.(webm|mp4|webp|png|gif|apng)$/i;

export function safeFxPath(p) {
  if (typeof p !== "string") return false;
  const s = p.trim();
  if (!s || s.length > 300) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(s) || s.startsWith("/") || s.startsWith("\\")) return false;
  if (s.split(/[\\/]/).includes("..")) return false;
  return MEDIA.test(s);
}
