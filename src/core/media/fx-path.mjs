/** A media file path an effect may play (scene-items R30): relative, no scheme, no "..", a media extension. Pure. */
const MEDIA = /\.(webm|mp4|webp|png|gif|apng)$/i;
/** Sound files Foundry plays (a setting that picks a sound, e.g. the skill tree learn sound). */
const AUDIO = /\.(wav|ogg|oga|mp3|m4a|flac|opus|webm|aac)$/i;

function safeRelative(p) {
  if (typeof p !== "string") return false;
  const s = p.trim();
  if (!s || s.length > 300) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(s) || s.startsWith("/") || s.startsWith("\\")) return false;
  return !s.split(/[\\/]/).includes("..");
}

export function safeFxPath(p) {
  return safeRelative(p) && MEDIA.test(p.trim());
}

export function safeSoundPath(p) {
  return safeRelative(p) && AUDIO.test(p.trim());
}
