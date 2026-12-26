import { isPlainObject } from "../deep.mjs";

/**
 * What the GM lined up to play (owner 2026-12-22, board 125 A). Pure. The world setting `musicQueue`:
 *   { schemaVersion, next: [uuid] (each plays once, before anything else), set: [uuid] (songs picked to play in that
 *     order, round and round), at: uuid (where the set is), mix: [uuid] (songs picked to sound together) }
 * With all of them empty, a playlist simply follows its own order.
 */
export const QUEUE_VERSION = 1;
const uuids = (list) => [...new Set((Array.isArray(list) ? list : []).filter((u) => typeof u === "string" && u))];
const queue = (q) => ({ schemaVersion: QUEUE_VERSION, next: [], set: [], at: "", mix: [], ...q });

export function readQueue(value) {
  const v = isPlainObject(value) && value.schemaVersion === QUEUE_VERSION ? value : {};
  return queue({ next: uuids(v.next), set: uuids(v.set), at: typeof v.at === "string" ? v.at : "", mix: uuids(v.mix) });
}

/** The GM started one song: a picked set goes on from there when the song is part of it, and ends when it is not. */
export function pickOne(q, uuid) {
  const inSet = q.set.includes(uuid);
  return queue({ next: q.next.filter((u) => u !== uuid), set: inSet ? q.set : [], at: inSet ? uuid : "" });
}
export const pickSet = (list) => { const set = uuids(list); return queue({ set, at: set[0] ?? "" }); };
export const pickMix = (list) => queue({ mix: uuids(list) });
export const addNext = (q, list) => queue({ ...q, next: [...q.next.filter((u) => !list.includes(u)), ...uuids(list)] });

/**
 * What follows a song. dir: 1 or -1 · again: a set starts over after its last song · there(uuid): the song still exists
 * → { play: uuid | null (stop) | undefined (the playlist's own order), q }
 */
export function step(q, uuid, { dir = 1, again = true, there = () => true } = {}) {
  const next = q.next.filter(there);
  if (dir === 1 && next.length) return { play: next[0], q: queue({ ...q, next: next.slice(1), at: q.set.includes(next[0]) ? next[0] : q.at }) };
  const set = q.set.filter(there);
  if (!set.length) return { play: undefined, q: queue({ ...q, next, set, at: "" }) };
  const from = set.indexOf(set.includes(uuid) ? uuid : q.at);
  const to = from + dir;
  if (to >= set.length && !again) return { play: null, q: queue({ next }) };
  const play = set[(to + set.length) % set.length];
  return { play, q: queue({ ...q, next, set, at: play }) };
}
