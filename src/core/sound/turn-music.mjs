import { isPlainObject } from "../deep.mjs";

/**
 * Music tied to a creature's turn, and what plays before and after it (owner 2026-12-22, board 124 A). Pure.
 * A playlist track carries flags.buxaframework.turn:
 *   { schemaVersion, who: [{ uuid, name, img }], each: "restart" | "resume", after: "back" | "stop", fade (seconds),
 *     on (it is playing for a turn right now, so it loops until the turn ends) }
 * uuid: an actor, or one token when only that token is meant. A creature has one song: linking another moves it.
 * The combat carries flags.buxaframework.music: what is playing for the turn, and what went quiet for it.
 *   { schemaVersion, begun, turn: uuid | null, held: [{ uuid, at }], list: uuid | null, before: [{ uuid, at }] }
 */
export const TURN_VERSION = 1;
export const TURN_FADE = Object.freeze({ initial: 1, max: 10 });

const person = (p) => (isPlainObject(p) && typeof p.uuid === "string" && p.uuid ? { uuid: p.uuid, name: String(p.name ?? ""), img: String(p.img ?? "") } : null);
const spots = (list) => (Array.isArray(list) ? list : []).filter((x) => typeof x?.uuid === "string").map((x) => ({ uuid: x.uuid, at: Number.isFinite(x.at) && x.at > 0 ? x.at : 0 }));

/** The track's turn flag, cleaned. A track nobody is linked to reads as null. */
export function readTurn(flag) {
  if (!isPlainObject(flag) || flag.schemaVersion !== TURN_VERSION) return null;
  const who = (Array.isArray(flag.who) ? flag.who : []).map(person).filter(Boolean);
  if (!who.length) return null;
  const fade = Number.isFinite(flag.fade) ? Math.max(0, Math.min(TURN_FADE.max, flag.fade)) : TURN_FADE.initial;
  return { who, each: flag.each === "resume" ? "resume" : "restart", after: flag.after === "stop" ? "stop" : "back", fade, on: flag.on === true };
}

/** Links or unlinks one creature. → the next flag value */
export function togglePerson(flag, p) {
  const cur = readTurn(flag) ?? { who: [], each: "restart", after: "back", fade: TURN_FADE.initial, on: false };
  const there = cur.who.some((x) => x.uuid === p.uuid);
  const who = there ? cur.who.filter((x) => x.uuid !== p.uuid) : [...cur.who, person(p)].filter(Boolean);
  return { schemaVersion: TURN_VERSION, ...cur, who };
}

/** The other tracks this creature is linked to (they lose it: one song per creature). tracks: [{ uuid, turn }] */
export const otherSongs = (tracks, uuid, except) => tracks.filter((t) => t.uuid !== except && t.turn?.who.some((p) => p.uuid === uuid));

/** The song for whoever acts. keys: the token's uuid first, then the actor's. → track | null */
export function songFor(keys, tracks) {
  for (const key of keys) {
    if (!key) continue;
    const hit = tracks.find((t) => t.turn?.who.some((p) => p.uuid === key));
    if (hit) return hit;
  }
  return null;
}

export function readCombatMusic(flag) {
  const f = isPlainObject(flag) && flag.schemaVersion === TURN_VERSION ? flag : {};
  return { ...(f.theme === true ? { theme: true } : {}), begun: f.begun === true, turn: typeof f.turn === "string" ? f.turn : null, held: spots(f.held), list: typeof f.list === "string" ? f.list : null, before: spots(f.before) };
}

/**
 * The turn moved on: what stops, goes quiet, plays and comes back.
 * state: readCombatMusic · song / last: { uuid, turn } of the new turn and of the one that was playing (or null)
 * playing: [{ uuid, at }] every music track playing now
 * → { stop, keep (its place), pause, play, resume, fade, state }, or null when nothing changes
 */
export function planTurn(state, song, last, playing) {
  if ((song?.uuid ?? null) === state.turn) return null;
  const others = playing.filter((p) => p.uuid !== state.turn && p.uuid !== song?.uuid);
  const out = { stop: state.turn, keep: last?.turn?.each === "resume", pause: [], play: null, resume: [], fade: (song ?? last)?.turn?.fade ?? TURN_FADE.initial };
  if (song) {
    // Music the GM put on during a turn takes the place of what was held before. The song itself may have been playing
    // as a plain track: it goes back to that afterwards.
    const now = state.turn ? others : playing;
    return { ...out, pause: others, play: song.uuid, state: { ...state, turn: song.uuid, held: now.length ? now : state.held } };
  }
  const back = state.turn && !others.length && (last?.turn?.after ?? "back") === "back";
  return { ...out, resume: back ? state.held : [], state: { ...state, turn: null, held: [] } };
}

/** What a look's own songs do (owner 2026-12-27): its turn song starts over each turn; a theme keeps its place. */
export const LOOK_TURN = Object.freeze({ who: [], each: "restart", after: "back", fade: TURN_FADE.initial, on: false });
export const LOOK_THEME = Object.freeze({ ...LOOK_TURN, each: "resume", fade: 1.5 });

/** The fight is over: the turn's song and the combat playlist stop, and what played before comes back. */
export function planEnd(state, playing) {
  const others = playing.filter((p) => p.uuid !== state.turn && !(state.list && p.uuid.startsWith(`${state.list}.`)));
  return { stop: state.turn, list: state.list, resume: others.length ? [] : state.list ? state.before : state.held };
}
