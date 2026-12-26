import { isPlainObject } from "../deep.mjs";

/**
 * Playlist tracks (board 58 A, owner 2026-11-14). Pure.
 * A track is a Foundry PlaylistSound. Buxa adds flags.buxaframework.track:
 *   { schemaVersion, source: "youtube" | "file", videoId?, title?, thumb?, duration?, start, end, fadeIn, fadeOut,
 *     startedAt? (server time ms when playback of the part began, YouTube sync) }
 * start/end trim the part that plays (seconds; end null = to the end). A YouTube track has path null.
 */
export const TRACK_VERSION = 1;
/** A plain file as a track: the whole song, no fades. */
export const WHOLE = Object.freeze({ source: "file", videoId: null, title: "", thumb: "", duration: null, start: 0, end: null, fadeIn: 0, fadeOut: 0, startedAt: null });
export const TRACK_LIMITS = Object.freeze({ seconds: 6 * 3600, fade: 30, title: 200 });

const YT_ID = /^[A-Za-z0-9_-]{11}$/;

/** "1h2m3s" / "93" / "1:33" → seconds, or null. */
function timeParam(t) {
  if (!t) return null;
  if (/^\d+$/.test(t)) return Number(t);
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t);
  if (m && (m[1] || m[2] || m[3])) return (Number(m[1] ?? 0) * 3600) + (Number(m[2] ?? 0) * 60) + Number(m[3] ?? 0);
  return null;
}

/**
 * A YouTube link (watch, youtu.be, shorts, embed, music, with or without ?t=) → { videoId, start } | null.
 * Plain ids are accepted too.
 */
export function parseYouTube(input) {
  const text = String(input ?? "").trim();
  if (YT_ID.test(text)) return { videoId: text, start: 0 };
  let url;
  try { url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`); } catch { return null; }
  const host = url.hostname.replace(/^www\.|^m\.|^music\./, "");
  let id = null;
  if (host === "youtu.be") id = url.pathname.slice(1).split("/")[0];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (url.pathname === "/watch") id = url.searchParams.get("v");
    else {
      const m = /^\/(?:shorts|embed|live|v)\/([^/?#]+)/.exec(url.pathname);
      if (m) id = m[1];
    }
  }
  if (!id || !YT_ID.test(id)) return null;
  const start = timeParam(url.searchParams.get("t") ?? url.searchParams.get("start"));
  return { videoId: id, start: start ?? 0 };
}

const num = (v, max) => (Number.isFinite(v) && v >= 0 && v <= max ? v : null);

/** The track flag, cleaned (unknown version → null, so Foundry plays the sound as a plain file). */
export function readTrack(flag) {
  if (!isPlainObject(flag) || flag.schemaVersion !== TRACK_VERSION) return null;
  const source = flag.source === "youtube" ? "youtube" : "file";
  if (source === "youtube" && !YT_ID.test(String(flag.videoId))) return null;
  const start = num(flag.start, TRACK_LIMITS.seconds) ?? 0;
  const endRaw = num(flag.end, TRACK_LIMITS.seconds);
  return {
    source,
    videoId: source === "youtube" ? flag.videoId : null,
    title: typeof flag.title === "string" ? flag.title.slice(0, TRACK_LIMITS.title) : "",
    thumb: typeof flag.thumb === "string" ? flag.thumb : "",
    duration: num(flag.duration, TRACK_LIMITS.seconds),
    start,
    end: endRaw !== null && endRaw > start ? endRaw : null,
    fadeIn: num(flag.fadeIn, TRACK_LIMITS.fade) ?? 0,
    fadeOut: num(flag.fadeOut, TRACK_LIMITS.fade) ?? 0,
    startedAt: Number.isFinite(flag.startedAt) ? flag.startedAt : null
  };
}

/** Problems in a trim edit: [] when fine. */
export function trimProblems({ start, end, fadeIn = 0, fadeOut = 0 }, duration = null) {
  const out = [];
  if (!(Number.isFinite(start) && start >= 0)) out.push("start");
  if (end !== null && !(Number.isFinite(end) && end > start)) out.push("end");
  if (duration && end !== null && end > duration + 0.05) out.push("end");
  if (duration && start >= duration) out.push("start");
  if (!(fadeIn >= 0 && fadeIn <= TRACK_LIMITS.fade)) out.push("fadeIn");
  if (!(fadeOut >= 0 && fadeOut <= TRACK_LIMITS.fade)) out.push("fadeOut");
  return [...new Set(out)];
}

/** How long the part lasts (null when the end is unknown). */
export const partLength = (t) => {
  const end = t.end ?? t.duration;
  return end === null || end === undefined ? null : Math.max(0, end - t.start);
};

/**
 * Where a client should be in the video now (YouTube sync, late joiners).
 * t: readTrack · now: server time ms · repeat: loops the part.
 * → { at: seconds in the video, ended: the part is over (not repeating) }
 */
export function positionAt(t, now, repeat = false) {
  const elapsed = t.startedAt === null ? 0 : Math.max(0, (now - t.startedAt) / 1000);
  const len = partLength(t);
  if (len === null || len <= 0) return { at: t.start + elapsed, ended: false };
  if (elapsed < len) return { at: t.start + elapsed, ended: false };
  return repeat ? { at: t.start + (elapsed % len), ended: false } : { at: t.start + len, ended: true };
}

/**
 * How loud a part is at a moment, by its fades alone (0 to 1). t: { start, end, fadeIn, fadeOut } · len: the track's
 * length, for a part that runs to the end. A looping part does not fade out.
 */
export function fadeAt(t, at, len = null, loop = false) {
  const end = t.end ?? len;
  const up = t.fadeIn > 0 ? (at - t.start) / t.fadeIn : 1;
  const down = !loop && t.fadeOut > 0 && end ? (end - at) / t.fadeOut : 1;
  return Math.max(0, Math.min(1, up, down));
}

/** 83.4 → "1:23", 3725 → "1:02:05"; tenths when asked: "1:23.4". */
export function fmtTime(sec, tenths = false) {
  if (!Number.isFinite(sec) || sec < 0) return "–:––";
  const whole = tenths ? Math.floor(sec) : Math.round(sec);
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;
  const tail = tenths ? `.${Math.floor((sec - Math.floor(sec)) * 10)}` : "";
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}${tail}` : `${m}:${String(s).padStart(2, "0")}${tail}`;
}

/** "1:23.4" / "83.4" / "1:02:05" → seconds, or null. */
export function parseTime(text) {
  const t = String(text ?? "").trim();
  if (!t) return null;
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
  const parts = t.split(":");
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) return null;
  return parts.reduce((acc, p) => acc * 60 + Number(p), 0);
}
