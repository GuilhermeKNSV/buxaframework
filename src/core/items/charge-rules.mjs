import { isPlainObject } from "../deep.mjs";
import { parseFormula, evaluate } from "../formula/formula.mjs";
import { usedOf, chargeState, USAGE_VERSION } from "./uses.mjs";

/**
 * How charges play with the rest of an item (owner 2026-12-24: "to really work in the whole picture and not just a
 * number"). Pure. What `rules.uses` can say besides max, onExhaust and recharge; everything is optional:
 *   cost: n                 what one use takes when the item has no dice groups (missing = 1)
 *   maxPlus: "{lv} / 2"     an equation of the holder added to the max
 *   start: "empty"          a new copy starts with none
 *   keep: 0..95             % chance that a use takes nothing
 *   empty: { kind }         without enough charges: "free" (rolls that take none still work; missing = this),
 *                           "lock" (nothing works) or "pay" ({ resource, amount } for each missing charge)
 *   bonuses: "charged" | "empty"   its worn bonuses count only then
 *   shared: "Name"          items with the same name on one character use the same charges
 *   exhaustChance: 1..100   how often the last charge really destroys, breaks or turns it
 *   gains, drains: [{ id, on, n, chance }]   charges that come or go when something happens; n: a number, dice, 0 = all
 * On a dice group: charge: false (takes none) or spend: { n, when: "rolls" | "wins" | "loses" }.
 */
export const CHARGE_WHEN = Object.freeze(["rolls", "wins", "loses"]);
/** wins … min: the roll of this item; other: another item or skill is used; the rest happen to who holds it. */
export const CHARGE_EVENTS = Object.freeze(["wins", "loses", "max", "min", "kill", "hurt", "turn", "fight", "other"]);
export const EMPTY_KINDS = Object.freeze(["free", "lock", "pay"]);
export const BONUS_WHEN = Object.freeze(["always", "charged", "empty"]);
export const CHARGE_LIMITS = Object.freeze({ events: 6, cost: 999, name: 40, keep: 95 });
/** "Spend more" of a dice group can take charges instead of a resource. */
export const CHARGES = "@charges";

const isInt = Number.isInteger;
const DICE = /^(\d{1,2})d(\d{1,3})\s*(?:([+-])\s*(\d{1,3}))?$/i;
export const isDiceAmount = (v) => typeof v === "string" && DICE.test(v.trim());
/** A stored amount: 0 (all), a number or dice. */
export const amountOk = (v, max = 999999) => (isInt(v) && v >= 0 && v <= max) || isDiceAmount(v);
/** What was typed in an amount box → what is stored: empty, "0" or a word = all. */
export function readAmount(raw) {
  const t = String(raw ?? "").trim();
  if (/^\d+$/.test(t)) return Number(t);
  return isDiceAmount(t) ? t.toLowerCase().replace(/\s+/g, "") : /\d/.test(t) ? t : 0;
}
/** An amount as a number; dice are rolled and give at least 1 (0 means all). roll(formula) → { total } */
export async function amountNow(v, roll) {
  if (!isDiceAmount(v)) return isInt(v) && v > 0 ? v : 0;
  return Math.max(1, Math.floor((await roll(v))?.total ?? 1));
}

const tests = (group) => Boolean(group?.against) && group.against.kind !== "none";
/** What one roll of this group takes: { n, when }. group null: an item without groups. */
export function groupCharge(rules, group) {
  if (!rules?.uses) return { n: 0, when: "rolls" };
  if (!group) return { n: rules.uses.cost ?? 1, when: "rolls" };
  if (group.charge === false) return { n: 0, when: "rolls" };
  return { n: group.spend?.n ?? 1, when: tests(group) && CHARGE_WHEN.includes(group.spend?.when) ? group.spend.when : "rolls" };
}
/** Can this group ask "if it wins"? Only one that is rolled against something. */
export const canAskWin = tests;

/** groupCharge plus the charges bought with "spend more". */
export function tollOf(rules, group, points = 0) {
  const c = groupCharge(rules, group);
  const extra = rules?.uses && group?.upTo?.resource === CHARGES ? Math.max(0, points) * (group.upTo.per ?? 1) : 0;
  return { n: c.n + extra, when: extra ? "rolls" : c.when };
}

/**
 * Are there charges for it? → { ok: true, take, pay: null | { resource, amount } } | { ok: false, reason, need, left }
 */
export function tollCheck(rules, usageFlag, n) {
  const st = chargeState(rules, usageFlag);
  if (!st.limited) return { ok: true, take: 0, pay: null };
  const empty = rules.uses.empty;
  if (st.exhausted && empty?.kind === "lock") return { ok: false, reason: "exhausted" };
  if (n <= st.remaining) return { ok: true, take: n, pay: null };
  if (empty?.kind === "pay" && empty.resource) return { ok: true, take: st.remaining, pay: { resource: empty.resource, amount: empty.amount * (n - st.remaining) } };
  return st.exhausted ? { ok: false, reason: "exhausted" } : { ok: false, reason: "few-charges", need: n, left: st.remaining };
}

/** Nothing on it can be used: every one of these groups wants more charges than are left. groups: [] = the item itself. */
export function lockedOut(rules, usageFlag, groups = []) {
  if (!rules?.uses) return null;
  let last = null;
  for (const g of groups.length ? groups : [null]) {
    const r = tollCheck(rules, usageFlag, tollOf(rules, g).n);
    if (r.ok) return null;
    if (!last || r.reason === "few-charges") last = r;
  }
  return last;
}

/** The rows of gains or drains that `on` sets off. */
export const rowsFor = (rules, dir, on) => (rules?.uses?.[dir] ?? []).filter((r) => on.includes(r.on));

/**
 * What a set of happenings changes. o: { roll(formula), random() } → { delta: + back / − gone, all: 1 | -1 | 0 }
 */
export async function eventDelta(rules, on, { roll, random = Math.random } = {}) {
  let delta = 0;
  let all = 0;
  for (const [dir, sign] of [["gains", 1], ["drains", -1]]) {
    for (const r of rowsFor(rules, dir, on)) {
      if ((r.chance ?? 100) < 100 && random() * 100 >= r.chance) continue;
      const n = await amountNow(r.n, roll);
      if (n) delta += sign * n; else all = sign;
    }
  }
  return { delta, all };
}

/** Moves the used count by a delta (+ gives back). → { usage, moved } (moved: what really changed; 0 = nothing) */
export function moveCharges(rules, usageFlag, { delta = 0, all = 0 } = {}) {
  const st = chargeState(rules, usageFlag);
  if (!st.limited) return { usage: usageFlag ?? null, moved: 0 };
  const left = all > 0 ? st.max : all < 0 ? 0 : Math.max(0, Math.min(st.max, st.remaining + delta));
  return { moved: left - st.remaining, usage: { ...(usageFlag ?? {}), schemaVersion: USAGE_VERSION, used: st.max - left, ...(rules.uses.maxPlus ? { max: st.max } : {}) } };
}

/** The rules with the max this holder has. resolve(ref) → number (null: no holder, the plain max stays). */
export function withMax(rules, resolve) {
  if (!rules?.uses?.maxPlus || !resolve) return rules;
  const p = parseFormula(rules.uses.maxPlus);
  if (!p.ok || !p.ast) return rules;
  let v;
  try { v = evaluate(p.ast, resolve); } catch { return rules; }
  if (!Number.isFinite(v)) return rules;
  return { ...rules, uses: { ...rules.uses, max: Math.max(1, Math.min(999999, rules.uses.max + Math.floor(v + 1e-9))), maxPlus: rules.uses.maxPlus, baseMax: rules.uses.max } };
}

/** Do its bonuses count with these charges? */
export function bonusesOn(rules, usageFlag) {
  const w = rules?.uses?.bonuses;
  if (!w || w === "always") return true;
  const max = usageFlag?.max ?? rules.uses.max;
  const some = usedOf(rules, usageFlag) < max;
  return w === "charged" ? some : !some;
}
/** Does this item read its live state for its charges? */
export const chargesLive = (rules) => Boolean(rules?.uses?.maxPlus || (rules?.uses?.bonuses && rules.uses.bonuses !== "always"));
export const sharedKey = (rules) => String(rules?.uses?.shared ?? "").trim().toLowerCase();

/** Checks the parts above. err(path, message) */
export function chargeErrors(u, err) {
  if (u.cost !== undefined && !(isInt(u.cost) && u.cost >= 1 && u.cost <= CHARGE_LIMITS.cost)) err("uses.cost", `1 to ${CHARGE_LIMITS.cost}`);
  if (u.maxPlus !== undefined && u.maxPlus !== "") {
    const p = typeof u.maxPlus === "string" ? parseFormula(u.maxPlus) : { ok: false, message: "an equation" };
    if (!p.ok) err("uses.maxPlus", p.message);
  }
  if (u.start !== undefined && !["full", "empty"].includes(u.start)) err("uses.start", "full or empty");
  if (u.keep !== undefined && !(isInt(u.keep) && u.keep >= 0 && u.keep <= CHARGE_LIMITS.keep)) err("uses.keep", `0 to ${CHARGE_LIMITS.keep} %`);
  if (u.bonuses !== undefined && !BONUS_WHEN.includes(u.bonuses)) err("uses.bonuses", "always, charged or empty");
  if (u.shared !== undefined && !(typeof u.shared === "string" && u.shared.length <= CHARGE_LIMITS.name)) err("uses.shared", `up to ${CHARGE_LIMITS.name} characters`);
  if (u.exhaustChance !== undefined && !(isInt(u.exhaustChance) && u.exhaustChance >= 1 && u.exhaustChance <= 100)) err("uses.exhaustChance", "1 to 100 %");
  if (u.empty !== undefined && u.empty !== null) {
    const e = u.empty;
    if (!isPlainObject(e) || !EMPTY_KINDS.includes(e.kind)) err("uses.empty", "free, lock or pay");
    else if (e.kind === "pay") {
      if (!(typeof e.resource === "string" && e.resource)) err("uses.empty.resource", "pick a resource");
      if (!(isInt(e.amount) && e.amount >= 1 && e.amount <= 999999)) err("uses.empty.amount", "1 or more");
    }
  }
  for (const dir of ["gains", "drains"]) {
    if (u[dir] === undefined) continue;
    if (!Array.isArray(u[dir])) { err(`uses.${dir}`, "a list"); continue; }
    if (u[dir].length > CHARGE_LIMITS.events) err(`uses.${dir}`, `at most ${CHARGE_LIMITS.events}`);
    u[dir].forEach((r, i) => {
      const f = `uses.${dir}.${i}`;
      if (!isPlainObject(r) || !CHARGE_EVENTS.includes(r.on)) return err(f, "pick when");
      if (!amountOk(r.n)) err(`${f}.n`, "a number, dice like 1d4, or all");
      if (r.chance !== undefined && !(isInt(r.chance) && r.chance >= 1 && r.chance <= 100)) err(`${f}.chance`, "1 to 100 %");
    });
  }
}
/** Checks a dice group's spend. */
export function spendErrors(g, f, err) {
  if (g.spend === undefined || g.spend === null) return;
  if (!isPlainObject(g.spend) || !(isInt(g.spend.n) && g.spend.n >= 1 && g.spend.n <= CHARGE_LIMITS.cost)) err(`${f}.spend`, `1 to ${CHARGE_LIMITS.cost} charges`);
  else if (g.spend.when !== undefined && !CHARGE_WHEN.includes(g.spend.when)) err(`${f}.spend.when`, "every roll, on a win or on a loss");
}
