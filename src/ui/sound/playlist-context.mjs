import { readTrack, partLength, fmtTime } from "../../core/sound/tracks.mjs";
import { percentOf } from "../../core/sound/channels.mjs";
import { readTurn } from "../../core/sound/turn-music.mjs";
import { guessCover, readList } from "../../core/sound/library.mjs";
import { readQueue } from "../../core/sound/queue.mjs";

/**
 * What the Playlists tab shows (boards 124 A and 125 A, owner 2026-12-22). Pure.
 * playlists: [{ id, uuid, name, mode, playing, fade (ms), channel, group: { id, name } | null, flag (flags.list), sounds:
 *   [{ id, uuid, name, playing, paused (seconds or null), repeat, volume (gain), flag (flags.track), turn (flags.turn), elapsed, length (the file's seconds, once known) }] }]
 * queue: core/sound/queue (songs lined up) · picks: uuids being picked, in order
 * last: uuid of the track shown as paused · held: the playlist a turn's song stands in for · page: the open playlist's id · query · folded: Set of group ids · localize, format
 */
const MODES = { [-1]: "single", 0: "order", 1: "shuffle", 2: "together" };
export const modeName = (m) => MODES[m] ?? "order";
const thumbOf = (id) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
const plain = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function buildPlaylistView({ playlists, queue = readQueue(null), picks = [], last = null, held = "", page = null, query = "", folded = new Set(), isGM, localize: L, format: F = (k, d) => `${L(k)} ${Object.values(d).join(" ")}` }) {
  const count = (n) => (n === 1 ? L("BUXA.Pl.OneTrack") : F("BUXA.Pl.Tracks", { n }));
  const live = [];
  let paused = null;

  const lists = playlists.map((pl) => {
    const set = readList(pl.flag);
    const mode = modeName(pl.mode);
    const ordered = mode === "order" || mode === "shuffle";
    const effects = mode === "single" && set.effects;
    const ambience = (pl.channel || "music") !== "music";
    // Without a picture of its own, a playlist wears its first video's.
    const video = pl.sounds.map((s) => readTrack(s.flag)).find((t) => t?.source === "youtube");
    const cover = set.cover || (video ? video.thumb || thumbOf(video.videoId) : guessCover(pl.name, pl.id));
    const tracks = pl.sounds.map((s, i) => {
      const t = readTrack(s.flag);
      const turn = readTurn(s.turn);
      const yt = t?.source === "youtube";
      const whole = t?.duration ?? s.length ?? null;
      const seconds = t ? partLength({ ...t, duration: whole }) : whole;
      const names = turn?.who.map((p) => p.name).join(", ") ?? "";
      const row = {
        id: s.id, uuid: s.uuid, listId: pl.id, listName: pl.name, name: s.name, playing: s.playing, volume: percentOf(s.volume ?? 0.5), n: i + 1,
        pick: picks.indexOf(s.uuid) + 1, turnIn: queue.set.indexOf(s.uuid) + 1, loops: !ordered && s.repeat,
        cover: t?.thumb || (yt ? thumbOf(t.videoId) : cover),
        whose: names ? F("BUXA.Pl.Whose", { name: names }) : "",
        next: queue.next.includes(s.uuid),
        length: seconds !== null ? fmtTime(seconds) : "", seconds, elapsed: s.elapsed ?? 0, onTurn: turn?.on === true, under: effects || ambience, steps: ordered || (mode === "single" && !effects), back: turn?.after !== "stop"
      };
      if (s.playing) live.push(row); else if (s.paused > 0 && s.uuid === last) paused = { ...row, elapsed: s.paused };
      return row;
    });
    const total = tracks.reduce((sum, t) => sum + (t.seconds ?? NaN), 0);
    return {
      id: pl.id, uuid: pl.uuid, name: pl.name, cover, playing: pl.playing, group: pl.group, mode, tracks, set,
      sub: [count(tracks.length), total >= 60 ? F("BUXA.Pl.Minutes", { n: Math.round(total / 60) }) : ""].filter(Boolean).join(", "),
      repeat: ordered ? { again: "all", one: "one", stop: "off" }[set.ends] : mode === "single" ? "off" : tracks.length && pl.sounds.every((s) => s.repeat) ? "all" : "off",
      fade: Math.round((pl.fade ?? 0) / 100) / 10, gain: percentOf(set.gain), effects, ambience
    };
  });

  // The turn's song leads, then the music; ambience and effects only when nothing else is there. A track the GM just
  // paused keeps its place, so it can go on.
  live.sort((a, b) => Number(b.onTurn) - Number(a.onTurn) || Number(a.under) - Number(b.under));
  const waits = isGM && paused && (!live.length || (live[0].under && !paused.under));
  const top = waits ? paused : live[0] ?? null;
  const now = top && {
    ...top, pct: top.seconds ? Math.min(100, Math.round((top.elapsed / top.seconds) * 1000) / 10) : 0, elapsedText: fmtTime(top.elapsed), lengthText: top.length,
    sub: !top.onTurn ? top.listName : held && top.back ? F("BUXA.Pl.TurnThenBack", { whose: top.whose, list: held }) : top.whose
  };
  const base = { isGM, now, others: live.filter((t) => t !== top), page: null, groups: [], results: null, empty: false };
  if (!isGM) return base;

  const words = plain(query.trim());
  if (words) {
    const has = (s) => plain(s).includes(words);
    const found = lists.flatMap((l) => l.tracks.filter((t) => has(t.name) || has(t.whose)));
    return { ...base, results: { lists: lists.filter((l) => has(l.name)), tracks: found } };
  }
  const open = lists.find((l) => l.id === page);
  if (open) return { ...base, page: open };

  const groups = new Map();
  for (const l of lists) {
    const id = l.group?.id ?? "";
    if (!groups.has(id)) groups.set(id, { id, name: l.group?.name ?? "", open: !folded.has(id), lists: [] });
    groups.get(id).lists.push(l);
  }
  const named = [...groups.values()].filter((g) => g.id).sort((a, b) => a.name.localeCompare(b.name));
  const loose = groups.get("");
  return { ...base, groups: [...named, ...(loose ? [{ ...loose, open: true, name: named.length ? L("BUXA.Pl.NoGroup") : "" }] : [])], empty: !lists.length };
}
