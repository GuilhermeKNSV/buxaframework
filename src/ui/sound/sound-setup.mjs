import { installPlaylistPanel } from "./playlist-panel.mjs";

/**
 * Sound (board 58 A, owner 2026-11-14): the Playlists tab and, later, the music picker. The YouTube player and the
 * track class are integrations; main hands them in.
 * deps: { env, openEqualizer(), openEditor(sound) } → { panel }
 */
export function setupSound({ env, openEqualizer, openEditor = (s) => s.sheet?.render(true) }) {
  const panel = installPlaylistPanel({ env, openEqualizer, openEditor });
  return { panel };
}
