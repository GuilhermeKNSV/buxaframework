import { installPlaylistPanel } from "./playlist-panel.mjs";
import { createMusicPickerClass, evenOutPlaylist } from "./music-picker.mjs";
import { createShowcaseMusic } from "./showcase-music.mjs";
import { createTracks } from "./tracks.mjs";
import { createTurnMusic } from "../../services/turn-music.mjs";

/**
 * Sound (board 58 A, playlists reworked on board 124 A): the Playlists tab, the trim window, the boss showcase's music
 * and the songs that play on someone's turn. The YouTube player and the track class are integrations; main hands them in.
 * deps: { env, gateway, BuxaAppMixin, openEqualizer(), yt, looks (services/looks: the songs a look brings) }
 * → { panel, pickMusic({ value, title, onPick }), editTrack(sound), showcaseMusic, turnMusic }
 */
export function setupSound({ env, gateway, BuxaAppMixin, openEqualizer, yt = null, looks = null }) {
  const MusicPicker = createMusicPickerClass(env.foundry.applications, BuxaAppMixin, { env, yt });
  const editTrack = (sound) => MusicPicker.edit(sound);
  const panel = installPlaylistPanel({ env, gateway, player: env.CONFIG.PlaylistSound.documentClass.player, openEqualizer, openEditor: editTrack, evenOut: (playlist) => evenOutPlaylist(env, playlist) });
  const showcaseMusic = createShowcaseMusic({ env, yt });
  const turnMusic = createTurnMusic({ env, gateway, busy: () => showcaseMusic.active(), looks });
  turnMusic.start();
  return { panel, editTrack, tracks: createTracks({ env, yt }), pickMusic: (o) => MusicPicker.pick(o), showcaseMusic, turnMusic };
}
