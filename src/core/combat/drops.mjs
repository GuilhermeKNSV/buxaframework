/**
 * NPC drop tables and kill records (M10-2; combat-death R16–R18, R21, R23, R24, R27, R40; I2, I3, I9). Pure.
 *
 * table (actor flag `drops`) = { schemaVersion, entries: [entry] }
 * entry = { id, item: item data snapshot (never the real inventory item, R23), chance 0..100, min 1..100, max min..100,
 *           dest: "corpse" | "ground", weights: { on, list: [w for min..max] } }
 * kill (token flag `kill`) = { schemaVersion, at, by, rolls: [{ entryId, qty, dest, item }],
 *        done: { defeated, ground, look }, corpse: { [receipt]: { entryId, item, qty, takenBy } } }
 */
import { isPlainObject, deepClone } from "../deep.mjs";

export const DROPS_VERSION = 1;
export const KILL_VERSION = 1;
export const DROP_LIMITS = Object.freeze({ qty: 100, capacity: 200, defaultCapacity: 12, weight: 1000 });
export const DESTS = Object.freeze(["corpse", "ground"]);
export const PRESETS = Object.freeze(["equal", "lower", "higher", "minimum"]);

const isInt = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
const span = (min, max) => max - min + 1;

/** A stored table, entry by entry: a broken entry is reported, never silently dropped (R27). → { entries, problems } */
export function readDrops(flag) {
  if (!isPlainObject(flag) || flag.schemaVersion !== DROPS_VERSION || !Array.isArray(flag.entries)) return { entries: [], problems: flag ? ["unreadable"] : [] };
  const entries = [];
  const problems = [];
  flag.entries.slice(0, DROP_LIMITS.capacity).forEach((e, i) => {
    const why = entryProblem(e);
    if (why) problems.push(`entry ${i + 1}: ${why}`);
    else entries.push(e);
  });
  return { entries, problems };
}

/** Why an entry cannot be used, or null. */
export function entryProblem(e) {
  if (!isPlainObject(e) || typeof e.id !== "string" || !e.id) return "no id";
  if (!isPlainObject(e.item) || typeof e.item.name !== "string") return "no item";
  if (!(typeof e.chance === "number" && e.chance >= 0 && e.chance <= 100)) return "chance must be 0 to 100";
  if (!isInt(e.min, 1, DROP_LIMITS.qty) || !isInt(e.max, e.min, DROP_LIMITS.qty)) return "quantity must be 1 to 100, min ≤ max";
  if (!DESTS.includes(e.dest)) return "destination must be corpse or ground";
  const w = e.weights;
  if (!isPlainObject(w) || typeof w.on !== "boolean" || !Array.isArray(w.list) || w.list.length !== span(e.min, e.max)) return "weights do not match the quantities";
  if (w.list.some((x) => !(typeof x === "number" && x >= 0 && x <= DROP_LIMITS.weight))) return "weights must be 0 to 1000";
  if (w.on && !w.list.some((x) => x > 0)) return "all weights are zero";
  return null;
}

/** A new entry from an item's data (R23: a snapshot). */
export function makeEntry(id, itemData) {
  const item = deepClone(itemData);
  delete item._id;
  return { id, item, chance: 100, min: 1, max: 1, dest: "corpse", weights: { on: false, list: [1] } };
}

/** Changing the quantity range keeps the odds of quantities still in range; new ones get the average weight (R40). */
export function withRange(entry, min, max) {
  const lo = Math.max(1, Math.min(DROP_LIMITS.qty, Math.round(min)));
  const hi = Math.max(lo, Math.min(DROP_LIMITS.qty, Math.round(max)));
  const old = new Map(entry.weights.list.map((w, i) => [entry.min + i, w]));
  const avg = old.size ? Math.max(1, Math.round([...old.values()].reduce((s, w) => s + w, 0) / old.size)) : 1;
  const list = Array.from({ length: span(lo, hi) }, (_, i) => old.get(lo + i) ?? avg);
  return { ...entry, min: lo, max: hi, weights: { ...entry.weights, list } };
}

/** Weight presets (R24): equal, lower quantities likelier, higher likelier, always the minimum. */
export function presetWeights(min, max, preset) {
  const n = span(min, max);
  return Array.from({ length: n }, (_, i) => {
    if (preset === "lower") return n - i;
    if (preset === "higher") return i + 1;
    if (preset === "minimum") return i === 0 ? 1 : 0;
    return 1;
  });
}

/** Live percent readout for the editor (R24): each quantity's chance of being the one dropped, given a hit. */
export function quantityOdds(entry) {
  const list = entry.weights.on ? entry.weights.list : entry.weights.list.map(() => 1);
  const total = list.reduce((s, w) => s + w, 0);
  return list.map((w, i) => ({ qty: entry.min + i, pct: total > 0 ? (100 * w) / total : 0 }));
}

const validRand = (r) => typeof r === "number" && Number.isFinite(r) && r >= 0 && r < 1;

/** One entry's roll (R17, I9). rand() → [0, 1). → quantity, or 0 for no drop. */
export function rollEntry(entry, rand) {
  if (entryProblem(entry)) return 0;
  const a = rand();
  if (!validRand(a) || !(a * 100 < entry.chance)) return 0;
  const list = entry.weights.on ? entry.weights.list : entry.weights.list.map(() => 1);
  const total = list.reduce((s, w) => s + w, 0);
  if (!(total > 0)) return 0;
  const b = rand();
  if (!validRand(b)) return 0;
  let pick = b * total;
  for (let i = 0; i < list.length; i++) {
    if (pick < list[i]) return entry.min + i;
    pick -= list[i];
  }
  // A rounding remainder past the end: the last quantity that can drop (a weight of 0 never does).
  return entry.min + list.findLastIndex((w) => w > 0);
}

/**
 * What the NPC carries, as corpse loot (owner 2026-11-14): a copy of each item (never the item itself), taken off
 * (not equipped), without Buxa bookkeeping a copy must not carry (a corpse receipt). items: [{ id, data, qty }].
 */
export function carriedLoot(items) {
  return (items ?? []).filter((i) => isPlainObject(i?.data) && Number.isInteger(i.qty) && i.qty > 0).map((i) => {
    const item = deepClone(i.data);
    delete item._id;
    if (isPlainObject(item.system) && "equipped" in item.system) item.system.equipped = false;
    if (isPlainObject(item.flags?.buxaframework)) delete item.flags.buxaframework.receipt;
    return { entryId: `carried:${i.id}`, qty: i.qty, dest: "corpse", item };
  });
}

/** The kill roll (R16 step 1), saved before anything else happens (I2). carried: carriedLoot(…), added to the corpse. */
export function makeKill(entries, { rand, at, by, receipt, carried = [] }) {
  const rolls = [];
  for (const e of entries) {
    const qty = rollEntry(e, rand);
    if (qty > 0) rolls.push({ entryId: e.id, qty, dest: e.dest, item: deepClone(e.item) });
  }
  rolls.push(...carried);
  const corpse = {};
  rolls.forEach((r, i) => { if (r.dest === "corpse") corpse[receipt(i)] = { entryId: r.entryId, item: r.item, qty: r.qty, takenBy: null }; });
  return { schemaVersion: KILL_VERSION, at, by, rolls, done: { defeated: false, ground: false, look: false }, corpse };
}

/** A stored kill record, or null. */
export function readKill(flag) {
  if (!isPlainObject(flag) || flag.schemaVersion !== KILL_VERSION || !Array.isArray(flag.rolls) || !isPlainObject(flag.done) || !isPlainObject(flag.corpse)) return null;
  return flag;
}

/** KILL, RETRY (killed but not finished), LOOT (finished) (R14). */
export function killState(kill) {
  if (!kill) return "kill";
  return kill.done.defeated && kill.done.ground && kill.done.look ? "loot" : "retry";
}

/** Ground drops with stable ids, so publishing again skips what is already there (R18). */
export function groundDrops(kill, tokenId) {
  return kill.rolls.map((r, i) => ({ ...r, i })).filter((r) => r.dest === "ground").map((r) => ({ id: `kill_${tokenId}_${r.i}`, item: r.item, qty: r.qty }));
}

/** What is still on a corpse (R22). */
export const corpseLeft = (kill) => Object.entries(kill?.corpse ?? {}).filter(([, c]) => !c.takenBy).map(([receipt, c]) => ({ receipt, ...c }));
