import { readTrack, partLength, fmtTime } from "../../core/sound/tracks.mjs";
import { percentOf } from "../../core/sound/channels.mjs";

const COVERS = ["violet", "red", "blue", "green", "gold"];
/** A steady colour per playlist (no picture of its own): its id picks one. */
export const coverOf = (id) => COVERS[[...String(id)].reduce((n, c) => n + c.charCodeAt(0), 0) % COVERS.length];

/**
 * The Playlists tab (board 58 A): "Now playing" on top, then the playlists with their tracks. Pure.
 * playlists: [{ id, name, mode, playing, sounds: [{ id, name, path, playing, repeat, volume, flag, elapsed }] }]
 * expanded: Set of playlist ids · isGM · L(localize) · modeLabel(mode)
 */
export function buildPlaylistView({ playlists, expanded, isGM, localize: L, modeLabel = (m) => String(m) }) {
  const rows = [];
  const view = playlists.map((pl) => {
    const cover = coverOf(pl.id);
    const sounds = pl.sounds.map((s, i) => {
      const t = readTrack(s.flag);
      const yt = t?.source === "youtube";
      const len = t ? partLength(t) : null;
      const trimmed = t && (t.start > 0 || t.end !== null);
      const row = {
        id: s.id, playlistId: pl.id, n: i + 1, name: s.name, playing: s.playing, repeat: s.repeat, volume: percentOf(s.volume ?? 0.5),
        source: yt ? "youtube" : "file", yt, thumb: yt ? (t.thumb || `https://i.ytimg.com/vi/${t.videoId}/mqdefault.jpg`) : "", cover,
        cut: trimmed ? `${fmtTime(t.start)}–${t.end !== null ? fmtTime(t.end) : fmtTime(t.duration ?? NaN)}` : "",
        length: len !== null ? fmtTime(len) : t?.duration ? fmtTime(t.duration) : "",
        lengthSec: len ?? t?.duration ?? null, elapsed: s.elapsed ?? 0
      };
      if (s.playing) rows.push({ ...row, playlistName: pl.name });
      return row;
    });
    return {
      id: pl.id, name: pl.name, cover, playing: pl.playing, count: sounds.length, mode: modeLabel(pl.mode),
      open: expanded.has(pl.id) || pl.playing, sounds
    };
  });
  const now = rows[0] ?? null;
  const pct = now?.lengthSec ? Math.min(100, Math.round((now.elapsed / now.lengthSec) * 100)) : 0;
  return {
    isGM,
    now: now ? { ...now, pct, elapsedText: fmtTime(now.elapsed), lengthText: now.length || "–:––", also: rows.length - 1 } : null,
    others: rows.slice(1),
    playlists: isGM ? view : [],
    empty: isGM && !view.length,
    hint: L("BUXA.Pl.PasteHint")
  };
}
