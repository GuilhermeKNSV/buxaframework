import { installPlaylistPanel } from "./playlist-panel.mjs";
import { createMusicPickerClass, evenOutPlaylist } from "./music-picker.mjs";
import { createShowcaseMusic } from "./showcase-music.mjs";

/**
 * Sound (board 58 A, owner 2026-11-14): the Playlists tab and the music picker. The YouTube player and the track
 * class are integrations; main hands them in.
 * deps: { env, BuxaAppMixin, openEqualizer(), yt } → { panel, pickMusic({ value, title, onPick }), editTrack(sound), showcaseMusic }
 */
export function setupSound({ env, BuxaAppMixin, openEqualizer, yt = null }) {
  const MusicPicker = createMusicPickerClass(env.foundry.applications, BuxaAppMixin, { env });
  const editTrack = (sound) => MusicPicker.edit(sound);
  const panel = installPlaylistPanel({ env, openEqualizer, openEditor: editTrack, evenOut: (playlist) => evenOutPlaylist(env, playlist) });
  return { panel, editTrack, pickMusic: (o) => MusicPicker.pick(o), showcaseMusic: createShowcaseMusic({ env, yt }) };
}
