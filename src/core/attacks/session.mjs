import { isPlainObject } from "../deep.mjs";
import { resolveTest, pickResults, momentOf } from "./engine.mjs";

/**
 * One use of an attack, kept on its chat message (flags.buxaframework.combatUse; docs/spec/combat-dice.md). Pure.
 * The message is the single source of truth: the card and the dice over tokens both draw from it.
 * { schemaVersion, item, attack, name, actor, user,
 *   test: null | { formula, faces, total, natural, mode, why },
 *   decided: null | decision, alone: [{ result, scale }]   (a CD test, or no test: decided at once, no targets)
 *   targets: [{ actor, token, name, counter: null | roll, test?: roll (a rerolled tie), decided, rows: [{ result, scale }] }],
 *   crit: null | "max" | "double" | "note",
 *   rolls: [{ id, result, entry, label, purpose, formula, total, max, min }],
 *   applied: { [key]: { amount, kind, undo } },
 *   paid: { use, win, loss } }
 * decision: { outcome, natural, total, crit, fumble, margin, why }
 */
export const SESSION_VERSION = 1;
export const SESSION_FLAG = "combatUse";

export function newSession({ item, attack, name, actor, user, test = null }) {
  return { schemaVersion: SESSION_VERSION, item, attack, name, actor, user, test, decided: null, targets: [], crit: null, rolls: [], applied: {}, paid: { use: false, win: false, loss: false } };
}

/** The session on a message's flags, or null (unknown version or broken data is ignored, ADR 0001). */
export function readSession(flags) {
  const s = flags?.[SESSION_FLAG];
  if (!isPlainObject(s) || s.schemaVersion !== SESSION_VERSION || !Array.isArray(s.targets) || !Array.isArray(s.rolls)) return null;
  return s;
}

const clone = (s) => structuredClone(s);
export const targetOf = (s, actor) => s.targets.find((t) => t.actor === actor) ?? null;

/** Targets dragged onto: several only when the test allows it; nobody twice. → { session, added } */
export function addTargets(s, list, { multi = false } = {}) {
  const out = clone(s);
  const added = [];
  for (const t of list) {
    if (!t?.actor || targetOf(out, t.actor)) continue;
    if (!multi && out.targets.length) break;
    out.targets.push({ actor: t.actor, token: t.token ?? null, name: t.name ?? "", counter: null, decided: null, rows: [] });
    added.push(t.actor);
  }
  return { session: out, added };
}

/** Drops a target that is still waiting to defend (its token or actor was deleted). Decided targets stay. */
export function dropTarget(s, actor) {
  const out = clone(s);
  out.targets = out.targets.filter((t) => t.actor !== actor || t.counter);
  return out;
}

/** Records a target's counter-roll and decides that target when it can. */
export function setCounter(s, actor, roll, attack, defaults) {
  const out = clone(s);
  const t = targetOf(out, actor);
  if (!t || t.counter || !out.test) return out;
  t.counter = { formula: roll.formula, faces: roll.faces, total: roll.total };
  decideInto(out, t, attack, defaults);
  return out;
}

function decideInto(s, t, attack, defaults) {
  const d = resolveTest(attack.test, defaults, t.test ?? s.test, t.counter);
  t.decided = d;
  const settled = d.outcome === "win" || d.outcome === "loss";
  const picked = settled ? pickResults(attack, defaults, d) : { rows: [], crit: null };
  t.rows = picked.rows.map(({ result, scale }) => ({ result: result.id, scale }));
  if (picked.crit) s.crit = picked.crit;
}

/** The GM settles a tie ("GM decides"): win or loss for that target. */
export function settleTie(s, actor, outcome, attack, defaults) {
  const out = clone(s);
  const t = targetOf(out, actor);
  if (!t?.decided || t.decided.outcome !== "ask" || !["win", "loss"].includes(outcome)) return out;
  const d = { ...t.decided, outcome };
  t.decided = d;
  const picked = pickResults(attack, defaults, d);
  t.rows = picked.rows.map(({ result, scale }) => ({ result: result.id, scale }));
  if (picked.crit) out.crit = picked.crit;
  return out;
}

/**
 * A tie to roll again: both rolls are replaced (the GM's client rolls both). The new test roll belongs to that target
 * only (t.test); the shared test changes only when the attack can't have other targets, who were or will be decided
 * against the first roll.
 */
export function rerollTie(s, actor, test, counter, attack, defaults) {
  const out = clone(s);
  const t = targetOf(out, actor);
  if (!t?.decided || t.decided.outcome !== "reroll") return out;
  t.test = { ...(t.test ?? out.test), ...test };
  if (attack.test?.multi !== true) out.test = t.test;
  t.counter = { formula: counter.formula, faces: counter.faces, total: counter.total };
  decideInto(out, t, attack, defaults);
  return out;
}

/** A CD test, or an attack with no test: decided right away, no target needed. */
export function decideAlone(s, attack, defaults) {
  const out = clone(s);
  const d = out.test ? resolveTest(attack.test, defaults, out.test) : null;
  out.decided = d;
  const picked = pickResults(attack, defaults, d);
  out.crit = picked.crit;
  out.alone = picked.rows.map(({ result, scale }) => ({ result: result.id, scale }));
  return out;
}

export const waitsForCounters = (s) => s.targets.some((t) => !t.decided || !["win", "loss"].includes(t.decided.outcome));

/** Where the use stands: "target" (drag onto someone) · "counter" · "results" (roll the next dice) · "done". */
export function stageOf(s, attack) {
  // "Roll dice only" (board 113): no test, so nobody to target or wait for.
  const againstActor = attack?.test?.against === "actor" && s.skipTest !== true;
  if (againstActor && !s.targets.length) return "target";
  if (againstActor && waitsForCounters(s)) return "counter";
  const fired = firedResults(s);
  const rolled = new Set(s.rolls.map((r) => r.result));
  const withDice = (attack?.results ?? []).filter((r) => fired.has(r.id) && (r.dice ?? []).length);
  return withDice.some((r) => !rolled.has(r.id)) ? "results" : "done";
}

/** Result ids that happen for anyone in this use. */
export function firedResults(s) {
  const ids = new Set((s.alone ?? []).map((r) => r.result));
  for (const t of s.targets) for (const r of t.rows ?? []) ids.add(r.result);
  return ids;
}

/** Which cost moment is due once everything is decided: "win" if anyone lost to it, else "loss". null while waiting. */
export function dueMoment(s) {
  if (s.decided !== null || s.alone) return momentOf(s.decided);
  if (!s.targets.length || waitsForCounters(s)) return null;
  return s.targets.some((t) => t.decided.outcome === "win") ? "win" : "loss";
}

/**
 * How much of a result reaches one actor: a target gets its own scale (0 when that result did not happen for them);
 * anyone else (healing a friend) gets all of it. A use with no targets: all of it.
 */
export function scaleFor(s, resultId, actor) {
  const t = targetOf(s, actor);
  if (!t) return firedResults(s).has(resultId) ? 1 : 0;
  return t.rows.find((r) => r.result === resultId)?.scale ?? 0;
}

export const appliedKey = (part, actor) => `${part}|${actor}`;
export const isApplied = (s, part, actor) => Boolean(s.applied?.[appliedKey(part, actor)]);

export function markApplied(s, part, actor, record) {
  const out = clone(s);
  out.applied[appliedKey(part, actor)] = record;
  return out;
}
export function unmarkApplied(s, key) {
  const out = clone(s);
  delete out.applied[key];
  return out;
}
export function addRolls(s, rolls) {
  const out = clone(s);
  out.rolls.push(...rolls);
  return out;
}
export function markPaid(s, moment) {
  const out = clone(s);
  out.paid[moment] = true;
  return out;
}
