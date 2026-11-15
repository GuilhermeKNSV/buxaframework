/**
 * YouTube playback for playlist tracks (board 58 A, owner 2026-11-14). The official YouTube IFrame player runs in each
 * client, hidden (owner's choice); it shows as a small corner player only while YouTube plays an ad, so the player can
 * press Skip, and hides again. Volume = track volume × the player's music volume (Equalize sound).
 * The IFrame API is loaded from youtube.com the first time a YouTube track plays.
 *
 * deps: { env, musicGain() → 0–1, onEnded(key), onError(key, code), onAd(key, on), labels: { ad, adHint } }
 * → { play(key, { videoId, at, end, volume, loop, fadeIn, onEnded?, onError? }) (per-play callbacks replace the shared ones), stop(key), has(key), time(key), duration(key),
 *     setVolume(key, v), refreshVolumes(), onReady(key, fn) }
 */
const API = "https://www.youtube.com/iframe_api";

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

  const gainOf = (p) => Math.round(Math.max(0, Math.min(1, p.volume * musicGain())) * 100);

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
      const state = y.getPlayerState();
      const t = y.getCurrentTime?.() ?? 0;
      const vid = y.getVideoData?.()?.video_id;
      const stuck = state === 1 && Math.abs(t - p.lastT) < 0.05;
      p.stuck = stuck ? p.stuck + 1 : 0;
      setAd(key, p, (vid && vid !== p.videoId) || p.stuck >= 3);
      if (!p.ad && p.wasAd) { y.seekTo(p.resync(), true); }
      p.wasAd = p.ad;
      p.lastT = t;
      // The part's end (a trimmed part, or the video end with no trim).
      if (!p.ad && p.end && t >= p.end - 0.15 && state === 1) {
        if (p.loop) y.seekTo(p.start, true); else finish(key);
      }
    }, 500);
  }

  function finish(key) {
    const p = players.get(key);
    if (!p || p.done) return;
    p.done = true;
    stop(key);
    (p.onEnded ?? onEnded)(key);
  }

  async function play(key, { videoId, at = 0, start = 0, end = null, volume = 1, loop = false, fadeIn = 0, resync = null, onEnded: endedFn = null, onError: errorFn = null }) {
    stop(key);
    const box = doc.createElement("div");
    box.className = "bxf-ytdock__box";
    box.innerHTML = `<div class="bxf-ytdock__frame"></div><div class="bxf-ytdock__cap"><b>${labels.ad ?? "YouTube ad"}</b> ${labels.adHint ?? ""}</div>`;
    const p = { videoId, start, end, volume, loop, box, player: null, timer: null, lastT: -1, stuck: 0, ad: false, wasAd: false, done: false, ready: [], resync: resync ?? (() => at), onEnded: endedFn, onError: errorFn };
    players.set(key, p);
    let YT;
    try { YT = await loadApi(); } catch { if (players.get(key) === p) { players.delete(key); (p.onError ?? onError)(key, -1); } return null; }
    if (players.get(key) !== p) return null;
    dockEl().append(box);
    p.player = new YT.Player(box.querySelector(".bxf-ytdock__frame"), {
      width: 200, height: 112, videoId,
      playerVars: { autoplay: 1, controls: 1, disablekb: 1, playsinline: 1, rel: 0, start: Math.floor(at), ...(end ? { end: Math.ceil(end) } : {}) },
      events: {
        onReady: (e) => {
          if (players.get(key) !== p) return e.target.destroy();
          e.target.setVolume(fadeIn > 0 ? 0 : gainOf(p));
          e.target.seekTo(at, true);
          e.target.playVideo();
          if (fadeIn > 0) fade(p, gainOf(p), fadeIn);
          p.isReady = true;
          watch(key, p);
          for (const fn of p.ready.splice(0)) fn(e.target);
        },
        onStateChange: (e) => {
          if (e.data !== YT.PlayerState.ENDED || p.ad) return;
          if (p.loop) { e.target.seekTo(p.start, true); e.target.playVideo(); } else finish(key);
        },
        onError: (e) => { if (players.get(key) !== p) return; p.done = true; stop(key); (p.onError ?? onError)(key, e?.data); }
      }
    });
    return p;
  }

  function fade(p, to, seconds) {
    const steps = Math.max(1, Math.round(seconds * 10));
    let i = 0;
    clearInterval(p.fadeTimer);
    p.fadeTimer = setInterval(() => {
      i += 1;
      p.player?.setVolume?.(Math.round((to * i) / steps));
      if (i >= steps) clearInterval(p.fadeTimer);
    }, 100);
  }

  function stop(key) {
    const p = players.get(key);
    if (!p) return;
    players.delete(key);
    clearInterval(p.timer);
    clearInterval(p.fadeTimer);
    if (p.ad) onAd(key, false);
    try { p.player?.destroy?.(); } catch { /* already gone */ }
    p.box.remove();
  }

  return {
    play, stop,
    has: (key) => players.has(key),
    time: (key) => players.get(key)?.player?.getCurrentTime?.() ?? null,
    duration: (key) => players.get(key)?.player?.getDuration?.() || null,
    setVolume(key, v) { const p = players.get(key); if (!p) return; p.volume = v; clearInterval(p.fadeTimer); p.player?.setVolume?.(gainOf(p)); },
    setLoop(key, loop) { const p = players.get(key); if (p) p.loop = loop; },
    refreshVolumes() { for (const p of players.values()) p.player?.setVolume?.(gainOf(p)); },
    onReady(key, fn) { const p = players.get(key); if (!p) return; if (p.isReady) fn(p.player); else p.ready.push(fn); },
    keys: () => [...players.keys()]
  };
}
