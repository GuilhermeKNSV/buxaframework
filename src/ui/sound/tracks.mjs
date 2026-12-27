import { MODULE_ID } from "../../data/module.mjs";
import { readTrack, WHOLE } from "../../core/sound/tracks.mjs";
import { createShowcaseMusic } from "./showcase-music.mjs";

/**
 * The tracks of the Playlists tab for windows that let the GM pick one (looks, forms): what a track is called, and
 * listening to it on this computer only. A plain sound file can be listened to as well.
 * → { info(uuid) → { title, list } | null, listen(uuid | path, over), hush() }
 */
const made = new WeakMap();
/** The world's track helper, for windows far from the sound setup (the Form page); null before it is made. */
export const tracksOf = (env) => made.get(env) ?? null;

export function createTracks({ env, yt = null }) {
  let over = null;
  const done = () => { const fn = over; over = null; fn?.(); };
  const player = createShowcaseMusic({ env, yt, key: "bxf-track-listen", onStop: done });
  const soundOf = (uuid) => { try { const s = uuid ? env.foundry.utils.fromUuidSync(uuid) : null; return s?.documentName === "PlaylistSound" ? s : null; } catch { return null; } };
  const info = (uuid) => { const s = soundOf(uuid); return s ? { title: s.name, list: s.parent?.name ?? "" } : null; };
  function listen(what, after = null) {
    player.stop();
    const s = soundOf(what);
    over = null;
    const t = s ? readTrack(s._source.flags?.[MODULE_ID]?.track) ?? WHOLE : WHOLE;
    player.start({ ...t, path: s ? s.path : what, volume: s?.volume ?? 0.6 }, { duck: "stop" });
    // Only now: start() begins by stopping what played, which would report this one as over.
    over = after;
  }
  const tracks = { info, listen, hush: () => player.stop() };
  made.set(env, tracks);
  return tracks;
}
