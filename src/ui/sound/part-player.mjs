import { fadeAt, WHOLE } from "../../core/sound/tracks.mjs";

/**
 * Listening while trimming (owner 2026-12-22): plays one song on this client from any second, at once, with the cut,
 * the fades and the volume as they are being changed. Three engines behind the same few calls: the decoded file (starts
 * without a gap), the file through an audio element when it cannot be decoded, and a YouTube video.
 * Inside the cut it plays the way the table will hear it; asked to start outside, it plays the song freely, so the GM
 * can listen on to find where the cut should go.
 * deps: { env, yt, onChange() (it started, stopped or learned the length) }
 * → { open({ videoId | path, buffer, host, volume }), play(from, { to }), pause(), time(), playing(), duration(), setPart(part),
 *     setLoop(on), setVolume(v), close() }
 */
const KEY = "bxf-trim";
const TICK = 25;

export function createPartPlayer({ env, yt = null, onChange = () => {} }) {
  let engine = null;
  let part = { ...WHOLE };
  let loop = false;
  let volume = 0.5;
  let on = false;
  let at = 0; // where it stands while silent
  let until = null; // a short listen: stop here
  let free = false; // started outside the cut
  let timer = null;

  const length = () => engine?.duration() || null;
  const endOf = () => part.end ?? length() ?? Infinity;
  const inside = (sec) => sec >= part.start - 0.05 && sec < endOf() - 0.02;
  const loud = (sec) => volume * (free ? 1 : fadeAt(part, sec, length(), loop));

  /** The decoded file: a new source for every start, on the client's music volume. */
  function bufferEngine(buffer) {
    const ctx = env.game.audio.music;
    let node = null;
    let gain = null;
    let zero = 0;
    const drop = () => {
      if (!node) return;
      const [n, g] = [node, gain];
      node = null;
      g.gain.setTargetAtTime(0, ctx.currentTime, 0.004); // no click
      n.stop(ctx.currentTime + 0.03);
    };
    return {
      start(sec, v) {
        drop();
        node = ctx.createBufferSource();
        gain = ctx.createGain();
        node.buffer = buffer;
        node.connect(gain);
        gain.connect(ctx.gainNode ?? ctx.destination);
        gain.gain.value = 0;
        gain.gain.setTargetAtTime(v, ctx.currentTime, 0.004);
        node.start(0, sec);
        zero = ctx.currentTime - sec;
      },
      stop: drop, close: drop,
      time: () => ctx.currentTime - zero,
      duration: () => buffer.duration,
      volume(v) { gain?.gain.setTargetAtTime(v, ctx.currentTime, 0.02); }
    };
  }

  function elementEngine(path) {
    const el = new env.Audio(path);
    const mine = () => env.game.settings.get("core", "globalPlaylistVolume") ?? 1;
    el.preload = "auto";
    el.addEventListener("loadedmetadata", () => onChange());
    const set = (v) => { el.volume = Math.max(0, Math.min(1, v * mine())); };
    return {
      start(sec, v) { el.currentTime = sec; set(v); el.play().catch(() => pause()); },
      stop() { el.pause(); }, close() { el.pause(); el.removeAttribute("src"); },
      time: () => el.currentTime, duration: () => (Number.isFinite(el.duration) ? el.duration : null), volume: set
    };
  }

  /** YouTube does its own fades, loop and end (integrations/youtube); it only stays silent until it gets there. */
  function videoEngine(videoId, host) {
    let known = null;
    yt.play(KEY, { videoId, host, volume, hold: true, keep: true, onEnded: () => ended(), onError: () => { on = false; onChange(); } });
    const look = env.setInterval(() => { known = yt.duration(KEY); if (known) { env.clearInterval(look); onChange(); } }, 200);
    return {
      video: true,
      start(sec) { this.part(); yt.setVolume(KEY, volume); yt.seek(KEY, sec); yt.resume(KEY); },
      part() { yt.setPart(KEY, free ? { start: 0, end: until, fadeIn: 0, fadeOut: 0 } : { start: part.start, end: until ?? part.end, fadeIn: part.fadeIn, fadeOut: part.fadeOut }); yt.setLoop(KEY, loop && !free && until === null); },
      stop() { yt.pause(KEY); }, close() { env.clearInterval(look); yt.stop(KEY); },
      time: () => yt.time(KEY), duration: () => known, volume() { yt.setVolume(KEY, volume); }
    };
  }

  function ended() {
    if (!on) return;
    at = free ? 0 : part.start;
    halt();
  }
  function halt() {
    env.clearInterval(timer);
    engine?.stop();
    if (!on) return;
    on = false;
    onChange();
  }

  function tick() {
    if (engine.video) return;
    const sec = engine.time();
    const stop = until ?? (free ? length() : endOf());
    if (stop && sec >= stop - 0.01) {
      if (loop && !free && until === null) return void engine.start(part.start, loud(part.start));
      return ended();
    }
    engine.volume(loud(sec));
  }

  function play(from = at, { to = null } = {}) {
    if (!engine) return;
    const len = length();
    const sec = Math.max(0, len ? Math.min(from, len - 0.05) : from);
    until = to;
    free = !inside(sec);
    at = sec;
    engine.start(sec, loud(sec));
    env.clearInterval(timer);
    timer = env.setInterval(tick, TICK);
    if (!on) { on = true; onChange(); }
  }
  function pause() {
    if (on) at = time();
    halt();
  }
  const time = () => (on ? engine?.time() ?? at : at);

  return {
    open({ videoId = null, path = null, buffer = null, host = null, volume: v = volume }) {
      close();
      volume = v;
      at = part.start;
      engine = videoId ? (yt ? videoEngine(videoId, host) : null) : buffer ? bufferEngine(buffer) : path ? elementEngine(path) : null;
    },
    play, pause, time,
    playing: () => on,
    duration: length,
    /** A new cut, heard at once: the song goes on where it is, now with these edges and fades. */
    setPart(next) {
      part = { ...part, ...next };
      if (!on) { if (!inside(at)) at = part.start; } else {
        until = null;
        const sec = time();
        if (sec >= endOf() && !free) return ended();
        free = !inside(sec);
      }
      engine?.part?.();
    },
    setLoop(next) { loop = next; engine?.part?.(); },
    setVolume(v) { volume = v; if (on) engine.volume(loud(time())); },
    close
  };
  function close() {
    env.clearInterval(timer);
    engine?.close();
    engine = null;
    on = false;
    at = 0;
  }
}
