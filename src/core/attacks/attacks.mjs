import { isPlainObject } from "../deep.mjs";
import { RULE_CHOICES } from "./defaults.mjs";

/**
 * Attacks on an item or skill (combat dice rework, docs/spec/combat-dice.md, boards 111–114). Pure.
 * rules.combat = { attacks: [attack] } — optional; items without it roll as before.
 * attack: { id, name, test: null | test, results: [result], costs: [cost], anims: [anim] }
 * test:   { count, faces, modifier, also?, bonus, label, rollMode, against: "cd" | "actor",
 *           cd: { op: "atLeast" | "exact" | "between", value, max }, counter: { count, faces, modifier, also?, bonus, label },
 *           critAt, fumbleAt (null = the die's max / 1), multi, and per rule "default" or an override (defaults.mjs),
 *           vsCats?: [{ id, cat, mode: "advantage" | "disadvantage" }] (roll mode against targets in a category) }
 * result: { id, on, from, to, name, dice: [diceEntry], attached: [{ id, uuid, target }], stacks: [{ id, uuid, n, who }],
 *           costs: [cost], steal: null | { amount: number | "damage", byCategory: [{ cat, resource }], resource } }
 *   on "range": from..to on the test (to null = and up); ranges of one attack never overlap.
 * cost:   the roll-plan cost shape plus when: "use" | "win" | "loss" (on an attack; a result's costs pay when it happens).
 * anim:   { id, basis: "natural" | "total" | "damage", op, value, max, preset | look }
 */
export const ATTACK_LIMITS = Object.freeze({ attacks: 8, results: 12, dice: 10, attached: 8, stacks: 8, costs: 4, anims: 12, steal: 12, vsCats: 12, name: 40 });
export const RESULT_ON = Object.freeze(["hit", "miss", "dodged", "crit", "fumble", "range", "maxDamage"]);
export const CD_OPS = Object.freeze(["atLeast", "exact", "between"]);
export const COST_WHEN = Object.freeze(["use", "win", "loss"]);
export const ANIM_BASIS = Object.freeze(["natural", "total", "damage"]);
export const ANIM_OPS = Object.freeze(["is", "atLeast", "atMost", "between", "max", "min"]);
export const ANIM_PRESETS = Object.freeze({
  good: ["angel", "emerald", "starburst", "crown", "rise"],
  bad: ["devil", "shatter", "skull", "melt", "storm"],
  other: ["shake", "pulse", "spin", "grow"]
});
export const ALL_PRESETS = Object.freeze([...ANIM_PRESETS.good, ...ANIM_PRESETS.bad, ...ANIM_PRESETS.other]);
export const LOOK_KEYS = Object.freeze(["glow", "grow", "shrink", "shake", "pulse", "float"]);
const TARGETS = ["target", "self"];
const MODS = ["none", "attribute", "proficiency"];
const ROLL_MODES = ["normal", "advantage", "disadvantage"];
const HEX = /^#[0-9a-fA-F]{6}$/;
const ID = /^[A-Za-z0-9_-]{1,40}$/;
const isInt = (v, lo = -999999, hi = 999999) => Number.isInteger(v) && v >= lo && v <= hi;
const isName = (v, max = ATTACK_LIMITS.name) => typeof v === "string" && v.length <= max;

export const attacksOf = (rules) => (Array.isArray(rules?.combat?.attacks) ? rules.combat.attacks : []);
export const hasTest = (attack) => isPlainObject(attack?.test);

/** A new attack: a test against an actor's 1d20 and one Hit result with no dice yet. */
export function newAttack(id, name, resultId) {
  return {
    id, name, results: [newResult(resultId, "hit")], costs: [], anims: [],
    test: { count: 1, faces: 20, modifier: { kind: "none" }, bonus: 0, label: "", rollMode: "normal", against: "actor",
      cd: { op: "atLeast", value: 10, max: null }, counter: { count: 1, faces: 20, modifier: { kind: "none" }, bonus: 0, label: "" },
      critAt: null, fumbleAt: null, multi: false,
      tie: "default", crit: "default", fumble: "default", dodged: "default", rangeBasis: "default", autoRoll: "default" }
  };
}
export function newResult(id, on, extra = {}) {
  return { id, on, from: null, to: null, name: "", dice: [], attached: [], stacks: [], costs: [], steal: null, ...extra };
}

function list(v, max, f, err, each) {
  if (v === undefined || v === null) return;
  if (!Array.isArray(v)) return err(f, "a list");
  if (v.length > max) err(f, `at most ${max}`);
  const ids = new Set();
  v.forEach((x, i) => {
    const g = `${f}[${i}]`;
    if (!isPlainObject(x)) return err(g, "an entry");
    if (!ID.test(x.id ?? "")) err(`${g}.id`, "missing id");
    else if (ids.has(x.id)) err(`${g}.id`, "duplicate id");
    else ids.add(x.id);
    each(x, g);
  });
}

function rollPart(r, f, err) {
  if (!isInt(r.count, 1, 100)) err(`${f}.count`, "1 to 100 dice");
  if (!isInt(r.faces, 2, 1000)) err(`${f}.faces`, "2 to 1000 faces");
  if (!MODS.includes(r.modifier?.kind)) err(`${f}.modifier`, "none, attribute or proficiency");
  else if (r.modifier.kind !== "none" && !(typeof r.modifier.key === "string" && r.modifier.key)) err(`${f}.modifier.key`, "pick what adds its modifier");
  if (r.also !== undefined && !(isPlainObject(r.also) && ["none", "proficiency"].includes(r.also.kind) && (r.also.kind === "none" || (typeof r.also.key === "string" && r.also.key)))) err(`${f}.also`, "none, or pick a proficiency");
  if (!isInt(r.bonus)) err(`${f}.bonus`, "whole number");
  if (!isName(r.label)) err(`${f}.label`, `text up to ${ATTACK_LIMITS.name} characters`);
}

function testErrors(t, f, err) {
  if (t === null || t === undefined) return;
  if (!isPlainObject(t)) return err(f, "a test or none");
  rollPart(t, f, err);
  if (!ROLL_MODES.includes(t.rollMode)) err(`${f}.rollMode`, "normal, advantage or disadvantage");
  if (!["cd", "actor"].includes(t.against)) err(`${f}.against`, "a CD or another actor");
  if (t.against === "cd") {
    if (!isPlainObject(t.cd) || !CD_OPS.includes(t.cd.op)) err(`${f}.cd.op`, "at least, exactly or between");
    else {
      if (!isInt(t.cd.value)) err(`${f}.cd.value`, "a whole number");
      if (t.cd.op === "between" && !(isInt(t.cd.max) && t.cd.max >= t.cd.value)) err(`${f}.cd.max`, "at least the lowest number");
    }
  }
  if (t.against === "actor") {
    if (!isPlainObject(t.counter)) err(`${f}.counter`, "what the other actor rolls");
    else rollPart(t.counter, `${f}.counter`, err);
  }
  for (const k of ["critAt", "fumbleAt"]) if (t[k] !== null && t[k] !== undefined && !isInt(t[k], 1, 1000)) err(`${f}.${k}`, "a die face, or none for the usual");
  if (t.multi !== undefined && typeof t.multi !== "boolean") err(`${f}.multi`, "on or off");
  list(t.vsCats, ATTACK_LIMITS.vsCats, `${f}.vsCats`, err, (x, g) => {
    if (!(typeof x.cat === "string" && x.cat)) err(`${g}.cat`, "pick a category");
    if (!["advantage", "disadvantage"].includes(x.mode)) err(`${g}.mode`, "advantage or disadvantage");
  });
  for (const k of ["tie", "crit", "fumble", "dodged", "rangeBasis", "autoRoll"]) {
    if (t[k] !== undefined && t[k] !== "default" && !RULE_CHOICES[k].includes(t[k])) err(`${f}.${k}`, `default or ${RULE_CHOICES[k].join(", ")}`);
  }
}

function stealErrors(s, f, err) {
  if (s === null || s === undefined) return;
  if (!isPlainObject(s)) return err(f, "what is stolen, or none");
  if (!(s.amount === "damage" || isInt(s.amount, 0))) err(`${f}.amount`, "a number, or the same as the damage");
  if (!(typeof s.resource === "string" && s.resource)) err(`${f}.resource`, "pick a resource");
  if (s.byCategory !== undefined && !(Array.isArray(s.byCategory) && s.byCategory.length <= ATTACK_LIMITS.steal)) err(`${f}.byCategory`, `a list of up to ${ATTACK_LIMITS.steal}`);
  (Array.isArray(s.byCategory) ? s.byCategory : []).forEach((c, i) => {
    if (!(typeof c?.cat === "string" && c.cat)) err(`${f}.byCategory[${i}].cat`, "pick a category");
    if (!(typeof c?.resource === "string" && c.resource)) err(`${f}.byCategory[${i}].resource`, "pick a resource");
  });
}

function resultErrors(r, f, err, { diceEntry, costErrors }) {
  if (!RESULT_ON.includes(r.on)) return err(`${f}.on`, "hit, miss, dodged, crit, fumble, range or max damage");
  if (r.on === "range") {
    if (!isInt(r.from)) err(`${f}.from`, "a whole number");
    if (r.to !== null && !(isInt(r.to) && isInt(r.from) && r.to >= r.from)) err(`${f}.to`, "at least the lowest number, or none for 'and up'");
  }
  if (!isName(r.name ?? "")) err(`${f}.name`, `text up to ${ATTACK_LIMITS.name} characters`);
  list(r.dice, ATTACK_LIMITS.dice, `${f}.dice`, err, (d, g) => diceEntry(d, g, err));
  list(r.attached, ATTACK_LIMITS.attached, `${f}.attached`, err, (a, g) => {
    if (!(typeof a.uuid === "string" && a.uuid)) err(`${g}.uuid`, "pick an effect");
    if (!TARGETS.includes(a.target)) err(`${g}.target`, "the target or yourself");
  });
  list(r.stacks, ATTACK_LIMITS.stacks, `${f}.stacks`, err, (s, g) => {
    if (!(typeof s.uuid === "string" && s.uuid)) err(`${g}.uuid`, "pick a stack");
    if (!(isInt(s.n, -99, 99) && s.n !== 0)) err(`${g}.n`, "-99 to 99, not 0 (below 0 removes)");
    if (!TARGETS.includes(s.who)) err(`${g}.who`, "the target or yourself");
  });
  list(r.costs, ATTACK_LIMITS.costs, `${f}.costs`, err, (c, g) => costErrors(c, g, err));
  stealErrors(r.steal, `${f}.steal`, err);
}

/** Ranges of one attack that overlap → [[i, j]] (result indexes). */
export function overlappingRanges(results) {
  const rs = (results ?? []).map((r, i) => ({ r, i })).filter(({ r }) => r?.on === "range" && Number.isInteger(r.from));
  const out = [];
  for (let a = 0; a < rs.length; a++) for (let b = a + 1; b < rs.length; b++) {
    const A = rs[a].r, B = rs[b].r, aTo = A.to ?? Infinity, bTo = B.to ?? Infinity;
    if (A.from <= bTo && B.from <= aTo) out.push([rs[a].i, rs[b].i]);
  }
  return out;
}

function animErrors(a, f, err) {
  if (!ANIM_BASIS.includes(a.basis)) err(`${f}.basis`, "die face, total or damage");
  if (!ANIM_OPS.includes(a.op)) err(`${f}.op`, "is, or more, or less, between, the max or the min");
  if (["is", "atLeast", "atMost", "between"].includes(a.op) && !isInt(a.value)) err(`${f}.value`, "a whole number");
  if (a.op === "between" && !(isInt(a.max) && a.max >= a.value)) err(`${f}.max`, "at least the lowest number");
  const hasPreset = a.preset !== undefined && a.preset !== null;
  if (hasPreset && !ALL_PRESETS.includes(a.preset)) err(`${f}.preset`, "pick an animation");
  if (!hasPreset) {
    if (!isPlainObject(a.look)) return err(`${f}.look`, "pick an animation or a look");
    if (a.look.color !== undefined && !HEX.test(a.look.color)) err(`${f}.look.color`, "a colour like #ffcc00");
    for (const k of LOOK_KEYS) if (a.look[k] !== undefined && typeof a.look[k] !== "boolean") err(`${f}.look.${k}`, "on or off");
  }
}

/**
 * Checks rules.combat. err(path, message). helpers: { diceEntry(d, f, err), costErrors(c, f, err) } — the item rules'
 * own dice-row and cost checks, passed in so dice rows stay one shape everywhere.
 */
export function validateCombat(combat, err, helpers) {
  if (combat === undefined || combat === null) return;
  if (!isPlainObject(combat)) return err("combat", "attacks, or none");
  if (!Array.isArray(combat.attacks)) return err("combat.attacks", "a list");
  list(combat.attacks, ATTACK_LIMITS.attacks, "combat.attacks", err, (a, f) => {
    if (!(isName(a.name) && a.name.trim())) err(`${f}.name`, `a name up to ${ATTACK_LIMITS.name} characters`);
    testErrors(a.test, `${f}.test`, err);
    list(a.results, ATTACK_LIMITS.results, `${f}.results`, err, (r, g) => resultErrors(r, g, err, helpers));
    for (const [i, j] of overlappingRanges(a.results)) err(`${f}.results[${j}].from`, `overlaps the range in row ${i + 1}`);
    list(a.costs, ATTACK_LIMITS.costs, `${f}.costs`, err, (c, g) => {
      helpers.costErrors(c, g, err);
      if (!COST_WHEN.includes(c.when)) err(`${g}.when`, "on use, on a win or on a loss");
    });
    list(a.anims, ATTACK_LIMITS.anims, `${f}.anims`, err, (x, g) => animErrors(x, g, err));
  });
}

/** Range gaps on a d-faces test (only for the warning in the tab): → [{ from, to }]. */
export function rangeGaps(results, low, high) {
  const rs = (results ?? []).filter((r) => r?.on === "range" && Number.isInteger(r.from)).sort((a, b) => a.from - b.from);
  if (!rs.length) return [];
  const gaps = [];
  let next = low;
  for (const r of rs) {
    if (r.from > next) gaps.push({ from: next, to: r.from - 1 });
    next = Math.max(next, r.to === null ? Infinity : r.to + 1);
  }
  if (next <= high) gaps.push({ from: next, to: high });
  return gaps;
}
