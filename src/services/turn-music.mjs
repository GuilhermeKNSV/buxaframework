import { MODULE_ID } from "../data/module.mjs";
import { planEnd, planTurn, readCombatMusic, readTurn, songFor, TURN_VERSION } from "../core/sound/turn-music.mjs";
import { readList } from "../core/sound/library.mjs";

/**
 * Turn music (owner 2026-12-22, board 124 A): when a creature with a linked song acts, the music that was playing goes
 * quiet and keeps its place, the song plays until the turn ends, and the music comes back. A playlist marked "plays in
 * combat" starts with the fight and gives way to what played before when it ends.
 * One client does it, the active GM's, on the documents: every player hears it, late joiners too. What was quieted is
 * kept on the combat, so a GM who reloads in the middle of a turn loses nothing. Ambience is never touched.
 * A hidden creature's song stays silent (it would tell the players who is there), and so does the song of a creature
 * whose boss showcase is playing its own music.
 *
 * deps: { env, gateway, busy() (the boss showcase has music on), logger }
 */
export function createTurnMusic({ env, gateway, busy = () => false, logger = console }) {
  let line = Promise.resolve();
  const mine = () => env.game.users?.activeGM?.isSelf === true;
  const flags = (doc) => doc?._source?.flags?.[MODULE_ID] ?? {};
  const soundOf = (uuid) => { try { const s = uuid ? env.foundry.utils.fromUuidSync(uuid) : null; return s?.documentName === "PlaylistSound" ? s : null; } catch { return null; } };
  const isMusic = (s) => (s.channel || s.parent?.channel || "music") === "music";
  const elapsed = (s) => (typeof s.bxfElapsed === "function" ? s.bxfElapsed() : s.sound?.currentTime ?? 0);
  const tracks = () => [...env.game.playlists].flatMap((p) => [...p.sounds]);
  const songs = () => tracks().map((s) => ({ uuid: s.uuid, turn: readTurn(flags(s).turn) })).filter((t) => t.turn);
  const playing = () => tracks().filter((s) => s.playing && isMusic(s)).map((s) => ({ uuid: s.uuid, at: elapsed(s) }));
  const keysOf = (c) => (c && !c.hidden ? [c.token?.uuid, c.actorId ? `Actor.${c.actorId}` : null, c.actor?.uuid] : []);

  /** Writes a set of track changes, one update per playlist. changes: Map(uuid → { playing, pausedTime, on? }) */
  async function write(changes, fade) {
    const lists = new Map();
    const at = env.game.time.serverTime;
    for (const [uuid, change] of changes) {
      const s = soundOf(uuid);
      if (!s) continue;
      const { on, ...data } = change;
      const flag = { hush: { ms: Math.round(fade * 1000), at }, ...(on === undefined ? {} : { turn: { on } }) };
      if (!lists.has(s.parent)) lists.set(s.parent, []);
      lists.get(s.parent).push({ _id: s.id, ...data, flags: { [MODULE_ID]: flag } });
    }
    for (const [list, sounds] of lists) {
      const after = new Map(sounds.map((u) => [u._id, u.playing]));
      const any = list.sounds.some((s) => after.get(s.id) ?? s.playing);
      await list.update({ playing: any, sounds });
    }
  }

  const save = (combat, state) => gateway.updateFlag(combat, "music", () => ({ schemaVersion: TURN_VERSION, ...state }), { context: { action: "turn-music" } });

  /** The song that stops, the tracks that go quiet and the ones that come back, as document changes. */
  function changesOf(plan) {
    const out = new Map();
    const stopping = soundOf(plan.stop);
    if (stopping) out.set(plan.stop, { playing: false, pausedTime: plan.keep && stopping.playing ? elapsed(stopping) : plan.keep ? stopping.pausedTime : null, on: false });
    for (const p of plan.pause ?? []) out.set(p.uuid, { playing: false, pausedTime: p.at || null });
    for (const p of plan.resume ?? []) out.set(p.uuid, { playing: true, pausedTime: p.at || null, ...(p.uuid === plan.stop ? { on: false } : {}) });
    if (plan.play) {
      const s = soundOf(plan.play);
      const keeps = readTurn(flags(s).turn)?.each === "resume";
      out.set(plan.play, { playing: true, pausedTime: keeps ? s?.pausedTime ?? null : null, on: true });
    }
    return out;
  }

  /** What a playlist opens with, from the top: its first track, all of them when they play together, none for a soundboard. */
  function firstOf(list) {
    const modes = env.CONST.PLAYLIST_MODES;
    if (list.mode === modes.DISABLED) return [];
    const all = [...list.sounds];
    return (list.mode === modes.SIMULTANEOUS ? all : all.filter((s) => s.id === list.playbackOrder[0])).map((s) => ({ uuid: s.uuid, at: 0 }));
  }

  /** The fight starts: the combat playlist takes over from what was playing. opening: its first tracks, not started yet. */
  async function begin(combat, old) {
    const list = [...env.game.playlists].find((p) => p.sounds.size && readList(flags(p).list).combat);
    const state = { ...old, begun: true };
    let opening = null;
    if (list && !list.playing) {
      state.list = list.uuid;
      state.before = playing();
      opening = firstOf(list);
      await write(new Map(state.before.map((p) => [p.uuid, { playing: false, pausedTime: p.at }])), 1);
    }
    await save(combat, state);
    return { state, opening };
  }

  async function check(id) {
    const combat = env.game.combats?.get(id);
    if (!mine() || !combat?.started || combat.active === false) return;
    let state = readCombatMusic(flags(combat).music);
    let opening = null;
    if (!state.begun) ({ state, opening } = await begin(combat, state));
    const all = songs();
    const song = busy() ? null : songFor(keysOf(combat.combatant), all);
    // The first to act has a song of their own: the playlist waits for its turn without a sound.
    if (opening && !song) await write(new Map(opening.map((p) => [p.uuid, { playing: true, pausedTime: null }])), 0);
    // A song the GM stopped, restarted or unlinked in the middle of the turn still ends with it.
    const last = state.turn ? { uuid: state.turn, turn: all.find((t) => t.uuid === state.turn)?.turn ?? null } : null;
    const plan = planTurn(state, song, last, opening ?? playing());
    if (!plan) return;
    await save(combat, plan.state);
    await write(changesOf(plan), plan.fade);
  }

  async function end(combat) {
    if (!mine()) return;
    const state = readCombatMusic(flags(combat).music);
    if (!state.turn && !state.list && !state.held.length) return;
    const plan = planEnd(state, playing());
    const list = plan.list ? env.foundry.utils.fromUuidSync(plan.list) : null;
    const changes = changesOf({ ...plan, keep: false });
    const back = new Set(plan.resume.map((p) => p.uuid));
    for (const s of list?.sounds ?? []) if (s.playing && !back.has(s.uuid)) changes.set(s.uuid, { playing: false, pausedTime: null, ...(s.uuid === plan.stop ? { on: false } : {}) });
    await write(changes, 1.5);
  }

  const queue = (fn) => { line = line.then(fn).catch((error) => logger.error("turn music failed", error)); return line; };
  /** A moment later, so the turn's own work (and a boss showcase) goes first; several calls end in one check. */
  const timers = new Map();
  function soon(combat) {
    if (!mine() || !combat?.id) return;
    env.clearTimeout(timers.get(combat.id));
    timers.set(combat.id, env.setTimeout(() => { timers.delete(combat.id); queue(() => check(combat.id)); }, 120));
  }

  function start() {
    env.Hooks.on("combatTurnChange", soon);
    // Initiative rolled or reset after the start moves the turn without combatTurnChange.
    env.Hooks.on("updateCombat", (combat, changed) => { if (["turn", "round", "started", "active"].some((k) => k in (changed ?? {}))) soon(combat); });
    for (const h of ["createCombatant", "deleteCombatant", "updateCombatant"]) env.Hooks.on(h, (c) => soon(c?.parent));
    env.Hooks.on("deleteCombat", (combat) => { env.clearTimeout(timers.get(combat.id)); timers.delete(combat.id); queue(() => end(combat)); });
    // A link made or removed during that creature's turn counts at once.
    env.Hooks.on("updatePlaylistSound", (_s, changed) => { if (changed?.flags?.[MODULE_ID]?.turn?.who !== undefined) soon(env.game.combats?.active); });
  }

  return { start, check, end, songs, idle: () => line };
}
