/**
 * The music bar beside My settings (owner 2026-12-05): a volume slider and a mute for this player only, shown while
 * music plays. Pure.
 */
import { toGain } from "./channels.mjs";

/** A sound's channel: its own, else its playlist's, else music (Foundry's default). */
const channelOf = (sound, playlist) => sound?.channel || playlist?.channel || "music";

/** True when any playlist sound on the music channel is playing. playlists: iterable of { channel, sounds } */
export function musicPlaying(playlists) {
  for (const p of playlists ?? []) {
    for (const s of p?.sounds ?? []) if (s?.playing && channelOf(s, p) === "music") return true;
  }
  return false;
}

/** The gain a click on mute gives. gain: now (0–1); remembered: the gain before muting, if any. → { gain, remember } */
export function toggleMute(gain, remembered) {
  if (gain > 0) return { gain: 0, remember: gain };
  const back = Number(remembered) > 0 ? Math.min(1, Number(remembered)) : toGain(0.5);
  return { gain: back, remember: null };
}
