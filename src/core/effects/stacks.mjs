/**
 * Stacks (board 68 A, owner 2026-11-21): an effect whose counter is the point. Pure.
 * A Stack is an effect with `kind: "stack"` and a `counter` block; everything else (triggers, modifiers, nature,
 * discovery) is the effect's own. Plain effects keep `kind: "effect"` (or no kind) and behave exactly as before.
 *
 * counter = {
 *   max: 0 (no max) | 1..9999,
 *   timers: "none" | "shared" | "each",     none: lasts until removed · shared: one timer · each: every stack its own
 *   again: "keep" | "refresh" | "extend",   one more arrives: timers running keep theirs · all start again · shared: + turns
 *   atMax: "ignore" | "refresh" | "turn",   one more arrives at the max: nothing · timers start again · turns into…
 *   into: { uuid, count } | null, consume: bool,
 *   does: bool                              "Does something": off = only a counter (triggers and modifiers sleep)
 * }
 * The turns, the moment they count down (countAt) and whose turns (turnRule) are the effect's own fields.
 *
 * Scaling (board 68: "per stack"): each payload and modifier may carry `scale`:
 *   once · times (× stacks) · dice (+1 die per stack: 1d1, 2d1, 3d1) · die (bigger die: 1d1, 1d2, 1d3) · percent (+pct% per extra stack)
 * Missing scale keeps the old behaviour: turn ticks and modifiers grow × stacks, "when applied/ends" once.
 */
export const COUNTER_TIMERS = Object.freeze(["none", "shared", "each"]);
export const COUNTER_AGAIN = Object.freeze(["keep", "refresh", "extend"]);
export const COUNTER_AT_MAX = Object.freeze(["ignore", "refresh", "turn"]);
export const SCALES = Object.freeze(["once", "times", "dice", "die", "percent"]);
const NO_MAX = 9999;
const DICE = /^\s*(\d{0,3})d(\d{1,4})(\s*[+-]\s*\d{1,4})?\s*$/i;

export const defaultCounter = () => ({ max: 3, timers: "none", again: "keep", atMax: "ignore", into: null, consume: true, does: false });

export const isStack = (e) => e?.kind === "stack";
/** The highest count this effect can reach. */
export const maxOf = (e) => (isStack(e) ? (e.counter?.max > 0 ? Math.min(e.counter.max, NO_MAX) : NO_MAX) : Math.min(e?.stack?.max ?? 1, NO_MAX));
/** Does this effect do anything mechanical (a stack with "Does something" off is only a counter)? */
export const doesSomething = (e) => !isStack(e) || e.counter?.does === true;

const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

/** Problems through err (the effect validator). Only checked on stacks. */
export function validateCounter(e, err, f) {
  if (e.kind !== undefined && !["effect", "stack"].includes(e.kind)) err(`${f}.kind`, "effect or stack");
  if (!isStack(e)) return;
  const c = e.counter;
  if (!c || typeof c !== "object") return err(`${f}.counter`, "the counter settings");
  if (!isInt(c.max, 0, NO_MAX)) err(`${f}.counter.max`, `0 (no max) to ${NO_MAX}`);
  if (!COUNTER_TIMERS.includes(c.timers)) err(`${f}.counter.timers`, "none, shared or each");
  if (!COUNTER_AGAIN.includes(c.again)) err(`${f}.counter.again`, "keep, refresh or add turns");
  if (!COUNTER_AT_MAX.includes(c.atMax)) err(`${f}.counter.atMax`, "ignore, refresh or turn into");
  if (c.atMax === "turn" && !(typeof c.into?.uuid === "string" && c.into.uuid && isInt(c.into.count, 1, NO_MAX))) err(`${f}.counter.into`, "pick what it turns into");
  if (typeof c.consume !== "boolean") err(`${f}.counter.consume`, "on or off");
  if (typeof c.does !== "boolean") err(`${f}.counter.does`, "on or off");
}

export function validateScale(p, err, f) {
  if (p?.scale !== undefined && !SCALES.includes(p.scale)) err(`${f}.scale`, "once, × stacks, +1 die, bigger die or +%");
  if (p?.scale === "percent" && !(typeof p.pct === "number" && Number.isFinite(p.pct) && p.pct >= 0 && p.pct <= 1000)) err(`${f}.pct`, "0 to 1000 %");
}

/** A stack's timers: none → null · shared → one number · each → one number per stack. */
export function timersFor(e, count) {
  if (!isStack(e)) return { remaining: e.mode === "timed" ? e.turns : null, timers: null };
  const t = e.counter.timers;
  if (t === "none" || e.mode !== "timed") return { remaining: null, timers: null };
  if (t === "shared") return { remaining: e.turns, timers: null };
  return { remaining: e.turns, timers: Array.from({ length: count }, () => e.turns) };
}

/**
 * Adding `count` stacks to a stack already on the actor (current instance). next: the newly made instance.
 * → { action: "update", instance, capped, added } | { action: "turn", into, consume, instance } | { action: "same", capped: true }
 */
export function addStacks(cur, next, count) {
  const e = next.effect;
  const c = e.counter;
  const max = maxOf(e);
  const have = cur.stacks;
  const room = Math.max(0, max - have);
  const added = Math.min(room, count);
  const over = count - added;
  // What the stack remembers: when and by whom it started, rules that ran "only the first time".
  const keep = { at: cur.at, by: cur.by, ...(Array.isArray(cur.fired) ? { fired: cur.fired } : {}) };
  // Timers of the stacks already there, then fresh ones for the new stacks.
  const t = c.timers;
  const timed = e.mode === "timed" && t !== "none";
  let remaining = cur.remaining ?? null;
  let timers = Array.isArray(cur.timers) ? [...cur.timers] : null;
  if (timed && t === "shared") remaining = c.again === "refresh" || remaining === null ? e.turns : c.again === "extend" ? Math.min(100000, remaining + e.turns * Math.max(1, added)) : remaining;
  if (timed && t === "each") {
    timers = (timers ?? Array.from({ length: have }, () => cur.remaining ?? e.turns));
    if (c.again === "refresh") timers = timers.map(() => e.turns);
    timers = [...timers, ...Array.from({ length: added }, () => e.turns)];
    remaining = Math.max(...timers);
  }
  const instance = { ...next, ...keep, stacks: have + added, remaining: timed ? remaining : null, timers: timed && t === "each" ? timers : null };
  if (over > 0 && have + added >= max) {
    if (c.atMax === "turn" && c.into?.uuid) return { action: "turn", into: { ...c.into }, consume: c.consume !== false, instance };
    if (c.atMax === "refresh" && timed) {
      const refreshed = { ...instance, remaining: e.turns, timers: t === "each" ? instance.timers.map(() => e.turns) : null };
      return { action: "update", instance: refreshed, capped: true, added };
    }
    if (!added) return { action: "same", capped: true };
  }
  return { action: "update", instance, capped: over > 0, added };
}

/** One turn of a stack with its own timer per stack: every timer counts down, the ones at zero fall off. */
export function tickEach(instance) {
  const timers = (instance.timers ?? []).map((n) => n - 1).filter((n) => n > 0);
  return { timers, stacks: timers.length, remaining: timers.length ? Math.max(...timers) : 0, lost: (instance.timers?.length ?? 0) - timers.length };
}

/**
 * A dice formula scaled by stacks. "2d6+1" with 3 stacks: dice → 6d6+1 · die → 2d18+1 · otherwise unchanged.
 * → the formula (string)
 */
export function scaleDice(formula, scale, stacks) {
  const m = DICE.exec(String(formula ?? ""));
  if (!m || stacks <= 1) return String(formula ?? "");
  const n = Number(m[1] || 1);
  const faces = Number(m[2]);
  const bonus = (m[3] ?? "").replace(/\s+/g, "");
  if (scale === "dice") return `${n * stacks}d${faces}${bonus}`;
  if (scale === "die") return `${n}d${faces * stacks}${bonus}`;
  return String(formula);
}

/**
 * How a payload's amount grows with stacks. → { formula?: string (dice), factor: number }
 * The amount (rolled, flat or %) is multiplied by factor; dice/die change the formula instead.
 */
export function payloadScale(p, stacks, legacyTimes) {
  const scale = p.scale ?? (legacyTimes ? "times" : "once");
  const n = Math.max(1, stacks);
  if (scale === "times") return { factor: n };
  if (scale === "percent") return { factor: 1 + ((p.pct ?? 0) / 100) * (n - 1) };
  if ((scale === "dice" || scale === "die") && p.amount?.mode === "dice") return { formula: scaleDice(p.amount.value, scale, n), factor: 1 };
  if (scale === "dice" || scale === "die") return { factor: n };
  return { factor: 1 };
}

/** A modifier's value with stacks: × stacks (default), once, or +pct% of it per extra stack. */
export function modifierValue(m, stacks) {
  const n = Math.max(1, stacks);
  if (m.scale === "once") return m.value;
  if (m.scale === "percent") return m.value * (1 + ((m.pct ?? 0) / 100) * (n - 1));
  return m.value * n;
}
