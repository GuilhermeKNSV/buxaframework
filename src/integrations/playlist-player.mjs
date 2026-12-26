import { addNext, pickMix, pickOne, pickSet, readQueue, step } from "../core/sound/queue.mjs";
import { readList } from "../core/sound/library.mjs";

/**
 * Starting and stopping music (owner 2026-12-22, board 125 A). One rule: a song takes the place of the song before it,
 * whatever playlist either is in. Ambience keeps playing under the music, sound effects play over it, and a playlist
 * whose tracks play together keeps its own. Every change is one write for all playlists, so nothing overlaps on the way.
 * deps: { env, moduleId } → the calls the Playlists tab and the Playlist document use
 */
export function createPlayer({ env, moduleId }) {
  const M = () => env.CONST.PLAYLIST_MODES;
  const flag = (p, key) => p?._source?.flags?.[moduleId]?.[key];
  const isEffects = (p) => p.mode === M().DISABLED && readList(flag(p, "list")).effects;
  const isLayers = (p) => p.mode === M().SIMULTANEOUS || isEffects(p);
  const isMusic = (s) => (s.channel || s.parent?.channel || "music") === "music" && !isEffects(s.parent);
  const elapsed = (s) => (typeof s.bxfElapsed === "function" ? s.bxfElapsed() : s.sound?.currentTime ?? 0);
  const find = (uuid) => { try { return env.foundry.utils.fromUuidSync(uuid) ?? null; } catch { return null; } };

  const queue = () => readQueue(env.game.settings.get(moduleId, "musicQueue"));
  async function save(q) {
    if (JSON.stringify(q) !== JSON.stringify(queue())) await env.game.settings.set(moduleId, "musicQueue", q);
  }

  /** The shuffle that begins with this track, so every other one still gets its turn after it. */
  function seedFrom(list, id) {
    const Random = env.foundry.dice?.MersenneTwister;
    const ids = list.sounds.map((s) => s.id);
    if (!Random || ids.length < 2) return null;
    for (let seed = 0; seed < 1000; seed++) {
      const mt = new Random(seed);
      let best = null;
      let low = Infinity;
      for (const x of ids) { const r = mt.random(); if (r < low) { low = r; best = x; } }
      if (best === id) return seed;
    }
    return null;
  }

  /**
   * Plays these tracks and quiets what they replace. again: from the top, also when one of them just ended ·
   * fresh: the GM chose it, so a shuffled playlist deals a new order from here · mix: they sound together
   */
  async function start(sounds, { again = false, fresh = false } = {}) {
    const on = new Set(sounds);
    const lists = new Set(sounds.map((s) => s.parent));
    const music = sounds.some(isMusic);
    const updates = [];
    for (const p of env.game.playlists) {
      const mine = lists.has(p);
      const changes = [];
      for (const s of p.sounds) {
        if (on.has(s)) changes.push({ _id: s.id, playing: true, pausedTime: again ? null : s.pausedTime ?? null });
        else if (mine ? !isLayers(p) && (s.playing || s.pausedTime) : music && s.playing && isMusic(s)) changes.push({ _id: s.id, playing: false, pausedTime: null });
      }
      if (!changes.length) continue;
      const after = new Map(changes.map((c) => [c._id, c.playing]));
      const update = { _id: p.id, playing: p.sounds.some((s) => after.get(s.id) ?? s.playing), sounds: changes };
      if (mine && fresh && p.mode === M().SHUFFLE) { const seed = seedFrom(p, sounds[0].id); if (seed !== null) update.seed = seed; }
      updates.push(update);
    }
    await env.getDocumentClass("Playlist").updateDocuments(updates, again ? { diff: false, forceSync: true } : {});
  }

  const stop = (sounds) => {
    const p = sounds[0]?.parent;
    const off = new Set(sounds);
    return p?.update({ playing: p.sounds.some((s) => s.playing && !off.has(s)), sounds: sounds.map((s) => ({ _id: s.id, playing: false, pausedTime: null })) });
  };

  /** The stop button: every song ends, also a paused one, with nothing left lined up. Ambience and effects have their own. */
  async function stopAll(sound) {
    const music = isMusic(sound);
    const updates = [];
    for (const p of env.game.playlists) {
      const off = p.sounds.filter((s) => (s.playing || s.pausedTime) && (music ? isMusic(s) : s.parent === sound.parent));
      if (off.length) updates.push({ _id: p.id, playing: p.sounds.some((s) => s.playing && !off.includes(s)), sounds: off.map((s) => ({ _id: s.id, playing: false, pausedTime: null })) });
    }
    if (music) await save(readQueue(null));
    if (updates.length) await env.getDocumentClass("Playlist").updateDocuments(updates);
  }

  /** One track, because the GM asked for it. */
  async function play(s) {
    if (isMusic(s)) await save(pickOne(queue(), s.uuid));
    await start([s], { fresh: true });
  }
  /** A whole playlist: from where it was paused, else from its first track; all of them when they play together. */
  async function playList(p) {
    const all = [...p.sounds];
    if (!all.length) return;
    const paused = all.filter((s) => s.pausedTime);
    const sounds = p.mode === M().SIMULTANEOUS ? (paused.length ? paused : all) : [paused[0] ?? p.sounds.get(p.playbackOrder[0])];
    if (sounds.some(isMusic)) await save(pickOne(queue(), sounds[0].uuid));
    await start(sounds);
  }
  const pauseList = (p) => p.update({ playing: false, sounds: p.sounds.filter((s) => s.playing).map((s) => ({ _id: s.id, playing: false, pausedTime: elapsed(s) || null })) });

  async function playSet(sounds) {
    await save(pickSet(sounds.map((s) => s.uuid)));
    await start([sounds[0]], { again: true });
  }
  async function playMix(sounds) {
    await save(pickMix(sounds.map((s) => s.uuid)));
    await start(sounds, { again: true });
  }
  /** → true when it waits its turn, false when nothing played and it simply started */
  async function playNext(sounds) {
    if (!env.game.playlists.some((p) => p.sounds.some((s) => s.playing && isMusic(s)))) { await (sounds.length > 1 ? playSet(sounds) : play(sounds[0])); return false; }
    await save(addNext(queue(), sounds.map((s) => s.uuid)));
    return true;
  }

  /** The next or previous track. ended: this one finished by itself, so a playlist may also stop here. */
  async function go(p, sound, { dir = 1, ended = false } = {}) {
    const again = !ended || readList(flag(p, "list")).ends !== "stop";
    if (isMusic(sound)) {
      const r = step(queue(), sound.uuid, { dir, again, there: (uuid) => Boolean(find(uuid)) });
      await save(r.q);
      if (r.play === null) return stop([sound]);
      if (r.play) return start([find(r.play)], { again: true });
    }
    if (ended && p.mode === M().DISABLED) return stop([sound]);
    const order = p.playbackOrder;
    const to = order.indexOf(sound.id) + dir;
    if (to >= order.length && !again) return stop([sound]);
    return start([p.sounds.get(order[(to + order.length) % order.length])], { again: true });
  }

  /** A track finished by itself. → false when the playlist's tracks play together (Foundry's own end is right) */
  async function ended(p, sound) {
    const mix = queue().mix;
    if (mix.includes(sound.uuid) && mix.some((u) => u !== sound.uuid && find(u)?.playing)) {
      if (readList(flag(p, "list")).ends === "stop") return stop([sound]);
      return p.update({ sounds: [{ _id: sound.id, playing: true, pausedTime: null }] }, { diff: false, forceSync: true });
    }
    if (isLayers(p)) return false;
    return go(p, sound, { ended: true });
  }

  return { isEffects, isLayers, isMusic, elapsed, queue, play, playList, pauseList, playSet, playMix, playNext, go, ended, stop, stopAll };
}
