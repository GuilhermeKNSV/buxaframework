import { ruleOf } from "./defaults.mjs";

/**
 * The combat dice rules (docs/spec/combat-dice.md). Pure: numbers in, decisions out; rolling is done elsewhere.
 * A roll is { faces: [kept die faces], total } — "natural" is the kept faces added up, before any modifier
 * (advantage keeps one d20, so its natural is that die).
 */
export const naturalOf = (roll) => (roll?.faces ?? []).reduce((a, b) => a + b, 0);

/** Crit and fumble on the test: natural at or above critAt (default: every die on its top face), at or below fumbleAt. */
export function critFumble(test, roll) {
  const n = naturalOf(roll);
  const top = Number.isInteger(test.critAt) ? test.critAt : test.count * test.faces;
  const low = Number.isInteger(test.fumbleAt) ? test.fumbleAt : test.count;
  return { natural: n, crit: n >= top, fumble: !(n >= top) && n <= low };
}

function beatsCd(cd, total) {
  if (cd.op === "exact") return total === cd.value;
  if (cd.op === "between") return total >= cd.value && total <= cd.max;
  return total >= cd.value;
}

/**
 * Who won the test. own: the user's roll; other: the defender's roll (against an actor) — omit against a CD.
 * → { outcome: "win" | "loss" | "reroll" | "ask", natural, total, crit, fumble, margin, why }
 *   A crit always wins; a fumble loses when the fumble rule says "miss". why: "crit" | "fumble" | "cd" | "beat" |
 *   "tie-attacker" | "tie-defender" | "tie-reroll" | "tie-gm" (shown on the card).
 */
export function resolveTest(test, defaults, own, other = null) {
  const { natural, crit, fumble } = critFumble(test, own);
  const total = own.total;
  const base = { natural, total, crit, fumble };
  if (crit) return { ...base, outcome: "win", margin: other ? total - other.total : null, why: "crit" };
  if (fumble && ruleOf(test, "fumble", defaults) === "miss") return { ...base, outcome: "loss", margin: other ? total - other.total : null, why: "fumble" };
  if (test.against === "cd") return { ...base, outcome: beatsCd(test.cd, total) ? "win" : "loss", margin: total - test.cd.value, why: "cd" };
  const margin = total - (other?.total ?? 0);
  if (margin !== 0) return { ...base, outcome: margin > 0 ? "win" : "loss", margin, why: "beat" };
  const tie = ruleOf(test, "tie", defaults);
  const outcome = tie === "attacker" ? "win" : tie === "defender" ? "loss" : tie === "reroll" ? "reroll" : "ask";
  return { ...base, outcome, margin: 0, why: `tie-${tie}` };
}

/** The number result ranges read: the natural roll or the total (the test's own rule, else the world's). */
export const rangeValue = (test, defaults, decided) => (ruleOf(test, "rangeBasis", defaults) === "total" ? decided.total : decided.natural);
const inRange = (r, v) => v >= r.from && (r.to === null || r.to === undefined || v <= r.to);

/**
 * Which result rows happen after the test. decided: resolveTest's answer (null when the attack has no test: a win).
 * → { rows: [{ result, scale }], crit: "max" | "double" | "note" | null }
 *   win: Hit rows + the matching range + Crit rows on a crit. loss: Miss rows; against an actor also Dodged rows,
 *   and Hit rows at half damage when the dodged rule says "half". Fumble rows on a fumble either way.
 *   crit: how the Hit and range damage changes (the crit rule), or null.
 */
export function pickResults(attack, defaults, decided) {
  const test = attack.test;
  const results = attack.results ?? [];
  const of = (on) => results.filter((r) => r.on === on).map((result) => ({ result, scale: 1 }));
  if (!test || !decided) return { rows: of("hit"), crit: null };
  const rows = [];
  if (decided.outcome === "win") {
    rows.push(...of("hit"));
    const v = rangeValue(test, defaults, decided);
    const range = results.find((r) => r.on === "range" && inRange(r, v));
    if (range) rows.push({ result: range, scale: 1 });
    if (decided.crit) rows.push(...of("crit"));
  } else if (decided.outcome === "loss") {
    rows.push(...of("miss"));
    if (test.against === "actor") {
      rows.push(...of("dodged"));
      if (ruleOf(test, "dodged", defaults) === "half") rows.push(...of("hit").map((x) => ({ ...x, scale: 0.5 })));
    }
  }
  if (decided.fumble) rows.push(...of("fumble"));
  const crit = decided.outcome === "win" && decided.crit ? ruleOf(test, "crit", defaults) : null;
  return { rows, crit };
}

/** A damage or healing row changed by a crit: "double" doubles the dice, "max" keeps them and maximizes. */
export function critRow(entry, crit) {
  if (crit === "double" && entry.mode === "fixed" && (entry.kind ?? "dice") === "dice") return { ...entry, count: entry.count * 2 };
  if (crit === "max" && (entry.kind ?? "dice") !== "fixed") return { ...entry, maximize: true };
  return entry;
}

/** Costs due at a moment: "use" (before rolling) or after the test ("win" / "loss"). No test counts as a win. */
export function costsDue(attack, moment) {
  return (attack.costs ?? []).filter((c) => c.when === moment);
}
export const momentOf = (decided) => (!decided || decided.outcome === "win" ? "win" : decided.outcome === "loss" ? "loss" : null);

/**
 * The roll mode after every source (the player's pick, the attack, category rules). 5e rule: any advantage and any
 * disadvantage cancel to normal; several of one kind count once. sources: [{ mode, why }] → { mode, why: [text] }
 */
export function combineRollMode(sources) {
  const adv = sources.filter((s) => s?.mode === "advantage");
  const dis = sources.filter((s) => s?.mode === "disadvantage");
  if (adv.length && dis.length) return { mode: "normal", why: [...adv, ...dis].map((s) => s.why).filter(Boolean) };
  const pick = adv.length ? adv : dis;
  return { mode: pick.length ? pick[0].mode : "normal", why: pick.map((s) => s.why).filter(Boolean) };
}

/** Which animation plays for a roll (first matching row). values: { natural, total, damage, low, high } */
export function animFor(anims, values) {
  for (const a of anims ?? []) {
    const v = values[a.basis];
    if (!Number.isFinite(v)) continue;
    const hit = a.op === "is" ? v === a.value : a.op === "atLeast" ? v >= a.value : a.op === "atMost" ? v <= a.value
      : a.op === "between" ? v >= a.value && v <= a.max : a.op === "max" ? v >= values.high : a.op === "min" ? v <= values.low : false;
    if (hit) return a;
  }
  return null;
}

/**
 * What a steal takes from one target: the resource for the target's first matching category, else the default one;
 * the amount is fixed or the damage dealt. → { resource, amount }
 */
export function stealFrom(steal, targetCats, damage) {
  const cats = new Set(targetCats ?? []);
  const match = (steal.byCategory ?? []).find((c) => cats.has(c.cat));
  const amount = steal.amount === "damage" ? Math.max(0, Math.floor(damage ?? 0)) : steal.amount;
  return { resource: match ? match.resource : steal.resource, amount };
}

/** Whether a test needs a counter-roll from the target before it can be decided. */
export const needsCounter = (attack) => attack?.test?.against === "actor";
