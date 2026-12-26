import { isPlainObject, deepClone } from "../deep.mjs";
import { parseTime, parseYouTube, readTrack, trimProblems, TRACK_VERSION, TRACK_LIMITS } from "../sound/tracks.mjs";
import { readList, LIST_VERSION } from "../sound/library.mjs";
import { readTurn, TURN_FADE, TURN_VERSION } from "../sound/turn-music.mjs";
import { readActorShowcase, readShowcaseMusic, withActorShowcase, SHOWCASE_DUCK, SHOWCASE_AFTER } from "../looks/looks.mjs";
import { readJournal, JOURNAL_VERSION, IMAGE_LIMIT } from "../journal/journal.mjs";
import { fillRows } from "./complete.mjs";

/**
 * Playlists, a creature's showcase and journal pictures from short rules (AI Bridge, owner 2026-12-24: "music from
 * youtube link"). Pure.
 * track = "https://youtu.be/…" | "music/theme.ogg" | { link | file, name, volume 0–1, loop, start, end, fadeIn, fadeOut,
 *   turn: { who: [actor uuid], each, after, fade } | [uuid] }
 * playlist = { cover, play, channel, volume 0–1, ends, combat, soundboard, fade (seconds), tracks }
 */
export const PLAY_MODES = Object.freeze({ single: -1, order: 0, shuffle: 1, together: 2 });
export const PLAY_CHANNELS = Object.freeze({ music: "music", ambience: "environment", interface: "interface" });
const AUDIO = /\.(aac|flac|m4a|mid|mp3|mp4|ogg|opus|wav|webm)$/i;
const watch = (id) => `https://www.youtube.com/watch?v=${id}`;
const isNum = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;
const wordOf = (table, v) => Object.keys(table).find((k) => table[k] === v);

/** Where a track plays from → { videoId, start } | { path } | { problem }. */
export function trackSource(raw) {
  const said = isPlainObject(raw) ? raw.link ?? raw.url ?? raw.youtube ?? raw.file ?? raw.path ?? raw.src : raw;
  const text = typeof said === "string" ? said.trim() : "";
  if (!text) return { problem: "link: a YouTube link or an audio file" };
  const yt = parseYouTube(text);
  if (yt) return yt;
  if (/youtu\.?be/i.test(text)) return { problem: /[?&]list=|\/playlist/i.test(text) ? "link: a whole YouTube playlist cannot be read; give the link of each video" : `link: ${text} is not the link of a video` };
  if (AUDIO.test(text.split(/[?#]/)[0])) return { path: text };
  return { problem: `link: ${text} is not a YouTube link or an audio file` };
}

const loud = (v) => (Number.isFinite(v) && v > 1 && v <= 100 ? v / 100 : v);
/** One track in its whole form, for a playlist or a showcase. */
function part(raw, say) {
  const t = isPlainObject(raw) ? raw : {};
  const from = trackSource(raw);
  if (from.problem) { say(from.problem); return null; }
  // "1:20" is a time, and 40 is a volume in percent.
  const at = (v) => (typeof v === "string" ? parseTime(v) ?? NaN : v);
  const out = { link: from.videoId ? watch(from.videoId) : from.path, name: typeof t.name === "string" ? t.name.trim() : "", volume: loud(t.volume) ?? 0.5, loop: (t.loop ?? t.repeat) === true, start: at(t.start) ?? from.start ?? 0, end: at(t.end) ?? null, fadeIn: at(t.fadeIn) ?? 0, fadeOut: at(t.fadeOut) ?? 0 };
  if (!out.name) out.name = typeof t.title === "string" && t.title.trim() ? t.title.trim().slice(0, TRACK_LIMITS.title) : from.videoId ? "YouTube" : decodeURIComponent(out.link.split("/").at(-1)).replace(/\.\w+$/, "").replace(/[-_]+/g, " ");
  if (!isNum(out.volume, 0, 1)) say("volume: 0 to 1");
  if (trimProblems(out).length || !isNum(out.start, 0, TRACK_LIMITS.seconds) || (out.end !== null && !(out.end > out.start))) say(`start, end, fadeIn and fadeOut: seconds; end after start; fades up to ${TRACK_LIMITS.fade}`);
  return out;
}
const flagOf = (t, thumb = "") => {
  const yt = parseYouTube(t.link);
  return { schemaVersion: TRACK_VERSION, source: yt ? "youtube" : "file", title: t.name, start: t.start, end: t.end, fadeIn: t.fadeIn, fadeOut: t.fadeOut, ...(yt ? { videoId: yt.videoId, thumb: thumb || `https://i.ytimg.com/vi/${yt.videoId}/mqdefault.jpg` } : {}) };
};

/** → { value: a whole playlist, errors } */
export function completePlaylist(given) {
  const g = isPlainObject(given) ? given : {};
  const errors = [];
  const pick = (k, table, plain) => { const v = g[k] ?? plain; if (!table.includes(v)) { errors.push(`${k}: ${table.join(", ")}`); return plain; } return v; };
  const soundboard = g.soundboard === true;
  const value = { cover: typeof g.cover === "string" ? g.cover : "", play: soundboard ? "single" : pick("play", Object.keys(PLAY_MODES), "order"), channel: pick("channel", Object.keys(PLAY_CHANNELS), "music"), volume: loud(g.volume) ?? 1, ends: pick("ends", ["again", "one", "stop"], "again"), combat: g.combat === true, soundboard, fade: g.fade ?? 0, tracks: [] };
  if (!isNum(value.volume, 0, 1)) errors.push("volume: 0 to 1");
  if (!isNum(value.fade, 0, 60)) errors.push("fade: 0 to 60 seconds");
  if (g.tracks !== undefined && !Array.isArray(g.tracks)) errors.push("tracks: a list");
  (Array.isArray(g.tracks) ? g.tracks : []).forEach((raw, i) => {
    const say = (m) => errors.push(`tracks.${i}.${m}`);
    // A track that was already there with nothing to play is left as it is.
    if (raw?.id && raw.link === "") { value.tracks.push({ turn: null, ...raw }); return; }
    const t = part(raw, say);
    if (!t) return;
    const asked = Array.isArray(raw.turn) ? { who: raw.turn } : typeof raw.turn === "string" ? { who: [raw.turn] } : raw.turn;
    let turn = null;
    if (isPlainObject(asked)) {
      const who = (Array.isArray(asked.who) ? asked.who : [asked.who]).map((p) => (isPlainObject(p) ? p.uuid : p)).filter((u) => typeof u === "string" && u);
      if (!who.length) say("turn.who: the creatures it plays for");
      if (asked.fade !== undefined && !isNum(asked.fade, 0, TURN_FADE.max)) say(`turn.fade: 0 to ${TURN_FADE.max} seconds`);
      turn = { who, each: asked.each === "resume" ? "resume" : "restart", after: asked.after === "stop" ? "stop" : "back", fade: asked.fade ?? TURN_FADE.initial };
    }
    value.tracks.push({ id: raw.id, ...t, turn });
  });
  const sung = new Map();
  value.tracks.forEach((t, i) => { for (const u of t.turn?.who ?? []) if (sung.has(u)) errors.push(`tracks.${i}.turn.who: a creature has one song, and this one has tracks.${sung.get(u)}`); else sung.set(u, i); });
  return { value, errors };
}

/** What Foundry stores. person(uuid) → { uuid, name, img } · sorts are set by the order of the list. */
export function playlistData(v, person = (uuid) => ({ uuid, name: "", img: "" })) {
  return {
    mode: PLAY_MODES[v.play], channel: PLAY_CHANNELS[v.channel], sorting: "m", fade: v.fade ? Math.round(v.fade * 1000) : null,
    list: { schemaVersion: LIST_VERSION, cover: v.cover, gain: v.volume, ends: v.ends, combat: v.combat, effects: v.soundboard },
    sounds: v.tracks.map((t, i) => ({ _id: t.id, name: t.name, path: parseYouTube(t.link) ? null : t.link, volume: t.volume, repeat: t.loop, sort: (i + 1) * 100, track: flagOf(t), turn: t.turn ? { schemaVersion: TURN_VERSION, ...t.turn, who: t.turn.who.map(person) } : null }))
  };
}

/** A stored playlist (source data) in the same whole form. */
export function shortPlaylist(src, moduleId = "buxaframework") {
  const l = readList(src.flags?.[moduleId]?.list);
  const sounds = [...(src.sounds ?? [])].sort((a, b) => (src.sorting === "a" ? String(a.name).localeCompare(b.name) : (a.sort ?? 0) - (b.sort ?? 0)));
  return {
    cover: l.cover, play: wordOf(PLAY_MODES, src.mode) ?? "order", channel: wordOf(PLAY_CHANNELS, src.channel) ?? "music", volume: l.gain, ends: l.ends, combat: l.combat, soundboard: l.effects && src.mode === PLAY_MODES.single, fade: (src.fade ?? 0) / 1000,
    tracks: sounds.map((s) => {
      const f = readTrack(s.flags?.[moduleId]?.track) ?? {};
      const turn = readTurn(s.flags?.[moduleId]?.turn);
      return { id: s._id, link: f.videoId ? watch(f.videoId) : s.path ?? "", name: s.name, volume: s.volume ?? 0.5, loop: s.repeat === true, start: f.start ?? 0, end: f.end ?? null, fadeIn: f.fadeIn ?? 0, fadeOut: f.fadeOut ?? 0, turn: turn ? { who: turn.who.map((p) => p.uuid), each: turn.each, after: turn.after, fade: turn.fade } : null };
    })
  };
}

/** A creature's showcase: { img, subtitle, music: link | track, duck, after } → the actor flag; errors are pushed. */
export function showcaseFlag(given, errors) {
  const g = typeof given === "string" ? { img: given } : given;
  if (!isPlainObject(g)) { errors.push('showcase: { "img", "subtitle", "music" }'); return null; }
  const say = (m) => errors.push(`showcase.${m}`);
  if (g.duck !== undefined && !SHOWCASE_DUCK.includes(g.duck)) say(`duck: ${SHOWCASE_DUCK.join(", ")}`);
  if (g.after !== undefined && !SHOWCASE_AFTER.includes(g.after)) say(`after: ${SHOWCASE_AFTER.join(", ")}`);
  let music = null;
  if (g.music) {
    const t = part(g.music, (m) => say(`music.${m}`));
    if (t) { const f = flagOf(t); music = readShowcaseMusic({ ...f, path: f.source === "file" ? t.link : null, name: t.name, volume: t.volume, repeat: t.loop }); if (!music) say("music: it cannot be played"); }
  }
  const { music: _m, ...rest } = deepClone(g);
  return withActorShowcase(null, { ...rest, music });
}
/** The showcase flag in the file's words, or null when there is nothing in it. */
export function shortShowcase(flag) {
  const s = readActorShowcase(flag);
  if (!s.img && !s.subtitle && !s.music) return null;
  const m = s.music;
  return { img: s.img, subtitle: s.subtitle, duck: s.duck, after: s.after, fit: s.fit, music: m ? { link: m.videoId ? watch(m.videoId) : m.path, name: m.name || m.title, volume: m.volume, loop: m.repeat, start: m.start, end: m.end, fadeIn: m.fadeIn, fadeOut: m.fadeOut } : null };
}

/** A journal that is not a quest or a tree: { cover, images: [path | { src, caption, hidden }] } → the journal flag. */
export function completeJournal(given, had = null) {
  const errors = [];
  const old = readJournal(had);
  const raw = given.images === null ? [] : given.images;
  if (raw !== undefined && !Array.isArray(raw)) errors.push("images: a list of pictures");
  const asked = fillRows((Array.isArray(raw) ? raw : []).map((i) => (typeof i === "string" ? { src: i } : i)), "i");
  const images = raw === undefined ? old.images : readJournal({ schemaVersion: JOURNAL_VERSION, images: asked }).images;
  if (raw !== undefined && images.length !== asked.length) errors.push(`images: each one is a path or { "src", "caption" }, up to ${IMAGE_LIMIT}`);
  const type = ["map", "tournament", "board"].includes(old.type) ? old.type : images.length ? "image" : "writing";
  return { value: { schemaVersion: JOURNAL_VERSION, type, cover: typeof given.cover === "string" ? given.cover : old.cover, images }, errors };
}
