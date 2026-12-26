/**
 * Combat turns and effect ticks (combat-death R10, R11, R38; effects turn triggers and durations). Pure.
 *
 * A turn is the active combatant moving forward (R38): a rewind, a reorder, or the current combatant being removed
 * and replaced at the same index is not a turn. A jump over several turns or rounds is one transition: the old
 * combatant's turn ends, the new one's starts, and the turns jumped over are only counted (R10: "skipped count"),
 * so durations still pass but no damage or healing runs for turns nobody played.
 */

/** state: { round, turn, combatantId } as Foundry's Combat#previous / #current. */
const pos = (s) => ({ round: Number(s?.round) || 0, turn: Number.isInteger(s?.turn) ? s.turn : 0 });

/**
 * What changed between two combat states. order: combatant ids in turn order (Combat#turns).
 * dead: ids that take no turn (defeated): jumping over them passes nobody's time.
 * → null (not a turn) | { end: id | null, start: id | null, passed: { [combatantId]: n }, passedAll: n }
 */
export function turnSteps(previous, current, order, dead = new Set()) {
  const a = pos(previous);
  const b = pos(current);
  if (b.round < 1 || !current?.combatantId) return null;
  if (b.round < a.round || (b.round === a.round && b.turn <= a.turn)) return null;
  const len = order.length;
  const passed = {};
  let passedAll = 0;
  const count = (i) => {
    const id = order[i];
    if (!id || dead.has(id)) return;
    passed[id] = (passed[id] ?? 0) + 1;
    passedAll += 1;
  };
  // Combat start (round 0 → 1): only the first turn starts.
  const started = a.round < 1;
  if (!started) {
    if (b.round === a.round) for (let i = a.turn + 1; i < b.turn; i++) count(i);
    else {
      for (let i = a.turn + 1; i < len; i++) count(i);
      for (let r = a.round + 1; r < b.round; r++) for (let i = 0; i < len; i++) count(i);
      for (let i = 0; i < b.turn; i++) count(i);
    }
  }
  return { end: started ? null : previous?.combatantId ?? null, start: current.combatantId, passed, passedAll };
}

/**
 * One turn back over the defeated. at: { round, turn } · dead: [boolean] in turn order
 * → { round, turn } | null (nobody dead on the way, or nobody to go back to: Foundry's own step does)
 */
export function stepBack(at, dead) {
  const from = Number.isInteger(at.turn) ? at.turn : dead.length;
  if (at.round < 1 || !dead.includes(false)) return null;
  for (let i = from - 1; i >= 0; i--) if (!dead[i]) return i === from - 1 ? null : { round: at.round, turn: i };
  const last = dead.lastIndexOf(false);
  // Before the first living one of round 1 there is only the start of the fight.
  if (at.round === 1) return null;
  return from === 0 && last === dead.length - 1 ? null : { round: at.round - 1, turn: last };
}

const after = (a, b) => pos(a).round > pos(b).round || (pos(a).round === pos(b).round && pos(a).turn > pos(b).turn);

/**
 * Replays never count twice (I1, R12): the furthest turn already processed is the high-water mark. A move to a turn
 * at or before it is nothing; a move past it counts only from the mark on (after a rewind, from where it had got to).
 * → the state to count from, or null when nothing is new.
 */
export function countFrom(previous, current, mark) {
  if (!mark || !Number.isFinite(Number(mark.round))) return previous;
  if (!after(current, mark)) return null;
  return after(previous, mark) ? previous : mark;
}

/** The once-per-real-change key (R11): the same state seen twice is one event. */
export const turnKey = (combatId, s) => `${combatId}:${pos(s).round}:${pos(s).turn}:${s?.combatantId ?? ""}`;

/**
 * How an applied effect follows a turn. phase: "start" | "end" · own: is it this actor's turn.
 * Timed effects follow their turnRule ("own" or "every" turn); other effects run on their own turns only.
 * An effect that is on because an item is worn never counts down: it lasts as long as the item is worn.
 * → null (nothing to do) | { run: boolean, remaining: number | null, expires: boolean }
 */
export function tickOf(instance, phase, own) {
  const e = instance.effect;
  const timed = e.mode === "timed" && instance.via !== "equipped" && Number.isInteger(instance.remaining);
  const rule = e.mode === "timed" ? e.turnRule : "own";
  if (rule === "own" && !own) return null;
  const run = e.triggers?.[phase]?.on === true;
  const counts = timed && e.countAt === phase;
  if (!run && !counts) return null;
  // Board 68: a stack whose stacks each have their own timer loses the ones that run out; it ends at zero stacks.
  if (counts && Array.isArray(instance.timers)) {
    const timers = instance.timers.map((t) => t - 1).filter((t) => t > 0);
    return { run, remaining: timers.length ? Math.max(...timers) : 0, timers, stacks: timers.length, expires: !timers.length };
  }
  const remaining = counts ? Math.max(0, instance.remaining - 1) : instance.remaining ?? null;
  return { run, remaining, expires: counts && remaining <= 0 };
}

/** Turns jumped over only pass time. n: this actor's own jumped turns · all: every jumped turn. */
export function passOf(instance, n, all) {
  const e = instance.effect;
  if (e.mode !== "timed" || instance.via === "equipped" || !Number.isInteger(instance.remaining)) return null;
  const k = e.turnRule === "every" ? all : n;
  if (k < 1) return null;
  if (Array.isArray(instance.timers)) {
    const timers = instance.timers.map((t) => t - k).filter((t) => t > 0);
    return { remaining: timers.length ? Math.max(...timers) : 0, timers, stacks: timers.length, expires: !timers.length };
  }
  const remaining = Math.max(0, instance.remaining - k);
  return { remaining, expires: remaining <= 0 };
}

/**
 * Automatic defeat (R29, R37): defeated at 0 HP. Unknown or empty HP (not a number, no maximum) never counts.
 * hp: { value, max } | null
 */
export function isDown(hp) {
  if (!hp || typeof hp.value !== "number" || !Number.isFinite(hp.value)) return false;
  if (typeof hp.max !== "number" || !(hp.max > 0)) return false;
  return hp.value <= 0;
}
