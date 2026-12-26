import { fadeAt } from "../core/sound/tracks.mjs";

/**
 * YouTube playback for playlist tracks (board 58 A, owner 2026-11-14). The official YouTube IFrame player runs in each
 * client, hidden (owner's choice); it shows as a small corner player only while YouTube plays an ad, so the player can
 * press Skip, and hides again. Volume = track volume × the player's music volume (Equalize sound) × the part's fades.
 * The IFrame API is loaded from youtube.com the first time a YouTube track plays.
 *
 * A trimmed track is never heard outside its part (owner 2026-12-22): YouTube starts on whole seconds and may begin at 0
 * after an ad, so the player stays silent until the video has really reached the asked second (`gate`).
 *
 * deps: { env, musicGain() → 0–1, onEnded(key), onError(key, code), onAd(key, on), labels: { ad, adHint } }
 * → { play(key, { videoId, at, start, end, volume, loop, fadeIn, fadeOut, hold (load only), keep (pause at the end instead of closing), host (its own place on
 *     screen), onEnded?, onError? }) (per-play
 *     callbacks replace the shared ones), stop(key, fade seconds), has(key), time(key), duration(key), setVolume(key, v),
 *     setLoop(key, on), setPart(key, part), seek(key, sec), pause(key), resume(key), refreshVolumes(), onReady(key, fn) }
 */
const API = "https://www.youtube.com/iframe_api";
const TICK = 125;
/** The video time does not move for this long while "playing": an ad is on. */
const STUCK = 1500;

export function createYouTube({ env, musicGain = () => 1, onEnded = () => {}, onError = () => {}, onAd = () => {}, labels = {} }) {
  const doc = env.document;
  const players = new Map();
  let apiReady = null;
  let dock = null;

  function loadApi() {
    if (env.YT?.Player) return Promise.resolve(env.YT);
    apiReady ??= new Promise((resolve, reject) => {
      const prev = env.onYouTubeIframeAPIReady;
      env.onYouTubeIframeAPIReady = () => { prev?.(); resolve(env.YT); };
      const s = doc.createElement("script");
      s.src = API;
      s.async = true;
      s.onerror = () => { apiReady = null; reject(new Error("YouTube player could not load")); };
      doc.head.append(s);
    });
    return apiReady;
  }

  function dockEl() {
    if (dock?.isConnected) return dock;
    dock = doc.createElement("div");
    dock.className = "bxf bxf-ytdock";
    dock.setAttribute("aria-live", "polite");
    doc.body.append(dock);
    return dock;
  }

  /** The volume to send now: silent until the asked second is reached, then the track's volume with its fades. */
  function setLoud(p) {
    let fade = 0;
    if (p.gate === null) {
      const length = p.player?.getDuration?.() || null;
      fade = p.leaving ? Math.max(0, 1 - (Date.now() - p.leaving.from) / p.leaving.ms) : fadeAt(p, p.player?.getCurrentTime?.() ?? p.start, length, p.loop);
    }
    const v = Math.round(Math.max(0, Math.min(1, p.volume * musicGain())) * fade * 100);
    if (v !== p.sent) { p.sent = v; p.player?.setVolume?.(v); }
  }

  /** Goes to a second of the video, silent until it is really there. */
  function go(p, sec) {
    p.gate = sec;
    p.asked = Date.now();
    setLoud(p);
    p.player?.seekTo?.(sec, true);
  }

  function setAd(key, p, on) {
    if (p.ad === on) return;
    p.ad = on;
    p.box.classList.toggle("is-ad", on);
    onAd(key, on);
  }

  /** An ad: the player says it is playing but the video time does not move, or another video id is loaded. */
  function watch(key, p) {
    clearInterval(p.timer);
    p.timer = setInterval(() => {
      const y = p.player;
      if (!y?.getPlayerState) return;
      const now = Date.now();
      const playing = y.getPlayerState() === 1;
      const t = y.getCurrentTime?.() ?? 0;
      const vid = y.getVideoData?.()?.video_id;
      if (!playing || Math.abs(t - p.lastT) >= 0.05) p.movedAt = now;
      p.lastT = t;
      setAd(key, p, Boolean(vid && vid !== p.videoId) || now - p.movedAt >= STUCK);
      if (!p.ad && p.wasAd) go(p, p.resync());
      p.wasAd = p.ad;
      if (p.ad) return;
      if (p.gate !== null && playing) {
        if (t >= p.gate - 0.05 && t < p.gate + 5) p.gate = null;
        else if (now - p.asked > 1000) go(p, p.gate);
      }
      setLoud(p);
      // The part's end (a trimmed part; the video's own end arrives as ENDED).
      if (p.gate === null && p.end && t >= p.end - 0.1 && playing) {
        if (p.loop) go(p, p.start); else finish(key);
      }
    }, TICK);
  }

  function finish(key) {
    const p = players.get(key);
    if (!p || p.done) return;
    // The trim window keeps its player: it only stops playing.
    if (p.keep) { p.player.pauseVideo?.(); return void (p.onEnded ?? onEnded)(key); }
    p.done = true;
    stop(key);
    (p.onEnded ?? onEnded)(key);
  }

  async function play(key, { videoId, at = 0, start = 0, end = null, volume = 1, loop = false, fadeIn = 0, fadeOut = 0, hold = false, keep = false, host = null, resync = null, onEnded: endedFn = null, onError: errorFn = null }) {
    stop(key);
    const box = doc.createElement("div");
    box.className = "bxf-ytdock__box";
    box.innerHTML = `<div class="bxf-ytdock__frame"></div><div class="bxf-ytdock__cap"><b>${labels.ad ?? "YouTube ad"}</b> ${labels.adHint ?? ""}</div>`;
    const p = { videoId, start, end, volume, loop, fadeIn, fadeOut, hold, keep, box, player: null, timer: null, lastT: -1, movedAt: Date.now(), gate: at, asked: Date.now(), sent: null, leaving: null, ad: false, wasAd: false, done: false, ready: [], resync: resync ?? (() => at), onEnded: endedFn, onError: errorFn };
    players.set(key, p);
    let YT;
    try { YT = await loadApi(); } catch { if (players.get(key) === p) { players.delete(key); (p.onError ?? onError)(key, -1); } return null; }
    if (players.get(key) !== p) return null;
    (host ?? dockEl()).append(box);
    p.player = new YT.Player(box.querySelector(".bxf-ytdock__frame"), {
      width: 200, height: 112, videoId,
      // Not by itself: before onReady it would play at YouTube's own volume, a moment before the cut.
      playerVars: { autoplay: 0, controls: 1, disablekb: 1, playsinline: 1, rel: 0, start: Math.floor(p.gate ?? at) },
      events: {
        onReady: (e) => {
          if (players.get(key) !== p) return e.target.destroy();
          p.isReady = true;
          go(p, p.gate ?? at);
          e.target.playVideo();
          watch(key, p);
          for (const fn of p.ready.splice(0)) fn(e.target);
        },
        onStateChange: (e) => {
          if (players.get(key) !== p) return;
          // Loaded only (the trim window): it stops as soon as it could play, which is when its length is known.
          if (e.data === YT.PlayerState.PLAYING && p.hold) { p.hold = false; e.target.pauseVideo?.(); return; }
          if (e.data !== YT.PlayerState.ENDED || p.ad) return;
          if (p.loop) { go(p, p.start); e.target.playVideo(); } else finish(key);
        },
        onError: (e) => { if (players.get(key) !== p) return; p.done = true; stop(key); (p.onError ?? onError)(key, e?.data); }
      }
    });
    return p;
  }

  function drop(key, p) {
    clearInterval(p.timer);
    if (p.ad) onAd(key, false);
    try { p.player?.destroy?.(); } catch { /* already gone */ }
    p.box.remove();
  }

  /** Stops, at once or over a fade. The key is free right away: the same track can start again while this one leaves. */
  function stop(key, fade = 0) {
    const p = players.get(key);
    if (!p) return;
    players.delete(key);
    if (!(fade > 0) || p.gate !== null || p.ad || !p.isReady) return drop(key, p);
    clearInterval(p.timer);
    p.leaving = { from: Date.now(), ms: fade * 1000 };
    p.timer = setInterval(() => { setLoud(p); if (Date.now() - p.leaving.from >= p.leaving.ms) drop(key, p); }, 80);
  }

  const on = (key, fn) => { const p = players.get(key); if (p) fn(p); };
  return {
    play, stop,
    has: (key) => players.has(key),
    /** Where the video is; null until it has reached the asked second. */
    time: (key) => { const p = players.get(key); return p && p.gate === null ? p.player?.getCurrentTime?.() ?? null : null; },
    duration: (key) => players.get(key)?.player?.getDuration?.() || null,
    setVolume(key, v) { on(key, (p) => { p.volume = v; setLoud(p); }); },
    setLoop(key, loop) { on(key, (p) => { p.loop = loop; }); },
    /** A new cut or new fades while it plays. */
    setPart(key, part) { on(key, (p) => { Object.assign(p, part); }); },
    seek(key, sec) { on(key, (p) => { if (p.isReady) go(p, sec); else p.gate = sec; }); },
    pause(key) { on(key, (p) => { if (p.isReady) p.player.pauseVideo?.(); else p.hold = true; }); },
    resume(key) { on(key, (p) => { p.hold = false; if (p.isReady) p.player.playVideo?.(); }); },
    refreshVolumes() { for (const p of players.values()) setLoud(p); },
    onReady(key, fn) { on(key, (p) => { if (p.isReady) fn(p.player); else p.ready.push(fn); }); },
    keys: () => [...players.keys()]
  };
}
