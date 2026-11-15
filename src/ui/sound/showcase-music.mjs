import { MODULE_ID } from "../../data/module.mjs";

const KEY = "bxf-showcase-music";
const DUCK = { quiet: 0.2, stop: 0, keep: 1 };

/**
 * The boss showcase music (board 58 A, owner 2026-11-14), on each client: a file (recommended: no ads, exact timing)
 * or a YouTube part, at the part's volume × the player's showcase share (Equalize sound), in the music channel.
 * While it plays, what the playlists play goes quiet / silent / stays, on this client only (nothing is written).
 * "back": it ends (fading) when the boss's first turn ends; "keep": it loops until the combat ends.
 * deps: { env, yt (integrations/youtube, for YouTube parts) }
 * → { start(music, { duck, after }), release(), stop(), active() }
 */
export function createShowcaseMusic({ env, yt = null }) {
  let sound = null;
  let timer = null;
  let ducked = [];
  let mode = null;
  let runs = 0;
  const share = () => env.game.settings.get(MODULE_ID, "showcaseVolume") ?? 1;

  function playingTracks() {
    return [...env.game.playlists].flatMap((p) => [...p.sounds].filter((s) => s.playing));
  }

  function duck(level) {
    if (level >= 1) return;
    ducked = playingTracks();
    for (const s of ducked) {
      if (s.bxfYouTube) yt?.setVolume(s.uuid, s.volume * level);
      else s.sound?.fade?.(s.volume * level, { duration: 800 });
    }
  }

  function unduck() {
    for (const s of ducked) {
      if (!s.playing) continue;
      if (s.bxfYouTube) yt?.setVolume(s.uuid, s.volume);
      else s.sound?.fade?.(s.volume, { duration: 1500 });
    }
    ducked = [];
  }

  async function start(m, { duck: d = "quiet", after = "back" } = {}) {
    stop();
    if (!m) return;
    mode = after;
    duck(DUCK[d] ?? DUCK.quiet);
    const loop = after === "keep" || m.repeat === true;
    const volume = Math.max(0, Math.min(1, (m.volume ?? 0.5) * share()));
    if (m.source === "youtube") {
      if (!yt || !m.videoId) return;
      // When the part ends (or cannot play), the playlists come back up, as they do after a file.
      const run = ++runs;
      const over = () => { if (runs === run) stop(); };
      yt.play(KEY, { videoId: m.videoId, at: m.start ?? 0, start: m.start ?? 0, end: m.end ?? null, volume, loop, fadeIn: m.fadeIn ?? 0, onEnded: over, onError: over });
      return;
    }
    if (!m.path) return;
    const s = env.game.audio.create({ src: m.path, context: env.game.audio.music, singleton: false });
    sound = s;
    try { await s.load(); } catch { sound = null; return; }
    if (sound !== s) return;
    s.play({ offset: m.start ?? 0, volume, fade: (m.fadeIn ?? 0) * 1000 });
    let fading = false;
    let looping = false;
    timer = setInterval(() => {
      if (sound !== s) return clearInterval(timer);
      if (!s.playing) { if (!looping) clearInterval(timer); return; }
      const end = m.end ?? s.duration;
      if (!end) return;
      if (!loop && !fading && m.fadeOut > 0 && s.currentTime >= end - m.fadeOut) { fading = true; s.fade(0, { duration: m.fadeOut * 1000 }); }
      if (s.currentTime < end - 0.05) return;
      if (loop) {
        if (looping) return;
        looping = true;
        Promise.resolve(s.stop()).then(() => { if (sound === s) s.play({ offset: m.start ?? 0, volume }); }).finally(() => { looping = false; });
        return;
      }
      stop();
    }, 100);
  }

  /** The boss's first turn is over: "back" ends the music (with its fade); "keep" waits for the combat's end. */
  function release() {
    if (mode !== "back") return;
    stop(true);
  }

  function stop(fade = false) {
    clearInterval(timer);
    const s = sound;
    sound = null;
    mode = null;
    if (s) {
      if (fade && s.playing) { s.fade(0, { duration: 1500 }); setTimeout(() => { try { s.stop(); } catch { /* stopped */ } }, 1600); }
      else { try { s.stop(); } catch { /* stopped */ } }
    }
    yt?.stop(KEY);
    unduck();
  }

  return { start, release, stop, active: () => mode !== null };
}
