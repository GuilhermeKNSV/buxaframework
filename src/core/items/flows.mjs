import { isPlainObject } from "../deep.mjs";
import { parseFormula, FORMULA_MAX } from "../formula/formula.mjs";
import { amountOk, isDiceAmount } from "./charge-rules.mjs";

/**
 * What a dice group does with resources, and the dice it adds by itself (owner 2026-12-24: "a resource steal, or a
 * resource heal… brainstorm more"). Pure. All optional on a group:
 *   flows: [{ id, kind: steal | heal | burn | give | refund,
 *             resource, into? (steal, give: arrives as another resource), over? (what does not fit goes there),
 *             who? (heal: "self" default | "target"; burn: "target" default | "self"),
 *             by: flat | roll | max | eq, amount: number or dice text (flat), 1..1000 % (roll, max, refund), eq: equation,
 *             when: always | wins | loses | max | min, chance? 1..100 }]
 *     steal takes from the target and gives the user exactly what was taken; burn takes and nobody gets it; give moves
 *     the user's own to the target; refund returns part of what this roll cost.
 *   more:  [{ id, if: their-low | their-high | self-low | self-high | fx | first | missed | round,
 *             resource + pct (low, high), effect (fx: an attached effect of the item), n (round), dice: "2d6" }]
 *   floor / cap: the total is never under / over this.
 */
export const FLOW_KINDS = Object.freeze(["steal", "heal", "burn", "give", "refund"]);
export const FLOW_BY = Object.freeze(["flat", "roll", "max", "eq"]);
export const FLOW_WHEN = Object.freeze(["always", "wins", "loses", "max", "min"]);
export const MORE_IF = Object.freeze(["their-low", "their-high", "self-low", "self-high", "fx", "first", "missed", "round"]);
export const FLOW_LIMITS = Object.freeze({ flows: 6, more: 6, amount: 999999, pct: 1000, total: 99999 });
const DICE = /^\d{1,2}d\d{1,4}$/;
const intIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

/** Who loses and who gains: { from, to } each "self", "target" or null (refund: neither). */
export function sidesOf(f) {
  if (f.kind === "steal") return { from: "target", to: "self" };
  if (f.kind === "give") return { from: "self", to: "target" };
  if (f.kind === "heal") return { from: null, to: f.who === "target" ? "target" : "self" };
  if (f.kind === "burn") return { from: f.who === "self" ? "self" : "target", to: null };
  return { from: null, to: null };
}
/** Does a use of this group need someone to be picked? */
export const aimsAt = (group) => (group?.flows ?? []).some((f) => { const s = sidesOf(f); return s.from === "target" || s.to === "target"; });
/** Can a win or a loss happen here? */
export const hasTest = (group) => Boolean(group?.against?.kind && group.against.kind !== "none");

/** Does it happen this time? o: { won, maxed, mined }; luck 0..100 */
export function flows(f, o, luck = 0) {
  if (f.when === "wins" && o.won !== true) return false;
  if (f.when === "loses" && o.won !== false) return false;
  if (f.when === "max" && !o.maxed) return false;
  if (f.when === "min" && !o.mined) return false;
  return luck < (f.chance ?? 100);
}

/** How much a row wants to move, when it is a share of something. total: the roll; max: the resource's max. */
export function shareOf(f, { total = 0, max = 0 } = {}) {
  const base = f.by === "roll" ? total : f.by === "max" ? max : 0;
  return Math.max(0, Math.floor((base * (Number(f.amount) || 0)) / 100 + 1e-9));
}

/** The most a row may ask for: what the GM's client checks before it touches someone else. max: that resource's max there. */
export function mostOf(f, max) {
  if (f.by === "max") return shareOf(f, { max });
  if (f.by !== "flat" && f.by !== undefined) return FLOW_LIMITS.amount;
  if (!isDiceAmount(f.amount)) return Number(f.amount) || 0;
  const m = /^(\d*)d(\d+)\s*(?:([+-])\s*(\d+))?$/i.exec(String(f.amount).trim());
  return m ? Number(m[1] || 1) * Number(m[2]) + (m[3] === "+" ? Number(m[4]) : 0) : FLOW_LIMITS.amount;
}

/**
 * What a player's request may move on someone they do not own: only a resource and a direction this row has for its
 * target, and never more than the row can ask for. → the change, 0 when it is not allowed
 */
export function allowedMove(row, resource, asked, max = 0) {
  const delta = Math.trunc(Number(asked)) || 0;
  if (!row || !delta) return 0;
  const side = sidesOf(row);
  const ids = delta > 0 ? [row.into || row.resource, row.over] : [row.resource];
  if ((delta > 0 ? side.to : side.from) !== "target" || !resource || !ids.includes(resource)) return 0;
  const most = mostOf(row, max);
  return Math.max(-most, Math.min(most, delta));
}

/**
 * The dice a group adds by itself this time. o: { self(id), their(id) → { value, max } | null, fx(attachment id) → how many
 * the target has, first, missed, round } → "2d6 + 1d8" or ""
 */
export function moreDice(group, o) {
  const part = (s) => (s && s.max > 0 ? (s.value / s.max) * 100 : null);
  const on = (m) => {
    if (m.if === "first") return o.first === true;
    if (m.if === "missed") return o.missed === true;
    if (m.if === "round") return (o.round ?? 0) >= (m.n ?? 1);
    if (m.if === "fx") return (o.fx?.(m.effect) ?? 0) > 0;
    const p = part(m.if.startsWith("self") ? o.self?.(m.resource) : o.their?.(m.resource));
    return p !== null && (m.if.endsWith("low") ? p <= m.pct : p >= m.pct);
  };
  return (group?.more ?? []).filter(on).map((m) => m.dice).join(" + ");
}
/** Does this group need to remember its last use (first of the fight, after a miss)? */
export const remembers = (group) => (group?.more ?? []).some((m) => m.if === "first" || m.if === "missed");

/** The total held between the group's lowest and highest. */
export const heldTotal = (group, total) => Math.max(group?.floor ?? -Infinity, Math.min(group?.cap ?? Infinity, total));

/** The least and the most of "3d6 + 2d8". → { min, max } */
export function spanOf(text) {
  const out = { min: 0, max: 0 };
  for (const p of String(text ?? "").split("+")) {
    const [c, f] = p.trim().split("d").map(Number);
    if (c > 0 && f > 0) { out.min += c; out.max += c * f; }
  }
  return out;
}

/** The most dice of a roll that show the same number (dice of the same size). roll.dice: Foundry's dice terms. */
export function matchOf(roll) {
  const seen = new Map();
  for (const d of roll?.dice ?? []) {
    for (const r of d.results ?? []) {
      if (r.discarded || r.active === false) continue;
      const k = `${d.faces}:${r.result}`;
      seen.set(k, (seen.get(k) ?? 0) + 1);
    }
  }
  return Math.max(0, ...seen.values());
}

export function flowErrors(g, f, err) {
  const list = (key, max, each) => {
    if (g[key] === undefined) return;
    if (!Array.isArray(g[key]) || g[key].length > max) { err(`${f}.${key}`, `at most ${max}`); return; }
    g[key].forEach((r, i) => (isPlainObject(r) ? each(r, `${f}.${key}.${i}`) : err(`${f}.${key}.${i}`, "a row")));
  };
  const res = (v) => typeof v === "string" && v !== "";
  list("flows", FLOW_LIMITS.flows, (r, p) => {
    if (!FLOW_KINDS.includes(r.kind)) { err(`${p}.kind`, "steal, restore, take away, give or a refund"); return; }
    if (r.when !== undefined && !FLOW_WHEN.includes(r.when)) err(`${p}.when`, "always, a win, a loss, the highest or the lowest roll");
    if (r.chance !== undefined && !intIn(r.chance, 1, 100)) err(`${p}.chance`, "1 to 100%");
    if (r.kind === "refund") { if (!intIn(r.amount, 1, 100)) err(`${p}.amount`, "1 to 100%"); return; }
    if (!res(r.resource)) err(`${p}.resource`, "pick a resource");
    if (r.into && !res(r.into)) err(`${p}.into`, "a resource");
    if (r.over && !res(r.over)) err(`${p}.over`, "a resource");
    if (r.who !== undefined && !["self", "target"].includes(r.who)) err(`${p}.who`, "the user or the target");
    const by = r.by ?? "flat";
    if (!FLOW_BY.includes(by)) err(`${p}.by`, "a number, a share or an equation");
    else if (by === "flat" && (!amountOk(r.amount) || r.amount === 0)) err(`${p}.amount`, "a number from 1, or dice like 1d6");
    else if ((by === "roll" || by === "max") && !intIn(r.amount, 1, FLOW_LIMITS.pct)) err(`${p}.amount`, `1 to ${FLOW_LIMITS.pct}%`);
    else if (by === "eq" && (typeof r.eq !== "string" || !r.eq.trim() || r.eq.length > FORMULA_MAX || !parseFormula(r.eq).ok)) err(`${p}.eq`, "an equation");
  });
  list("more", FLOW_LIMITS.more, (r, p) => {
    if (!MORE_IF.includes(r.if)) { err(`${p}.if`, "when it adds the dice"); return; }
    if (typeof r.dice !== "string" || !DICE.test(r.dice)) err(`${p}.dice`, "dice like 2d6");
    if (/^(their|self)-/.test(r.if)) {
      if (!res(r.resource)) err(`${p}.resource`, "pick a resource");
      if (!intIn(r.pct, 0, 100)) err(`${p}.pct`, "0 to 100%");
    }
    if (r.if === "fx" && !res(r.effect)) err(`${p}.effect`, "pick an effect");
    if (r.if === "round" && !intIn(r.n, 1, 99)) err(`${p}.n`, "round 1 to 99");
  });
  for (const k of ["floor", "cap"]) if (g[k] !== undefined && g[k] !== null && !intIn(g[k], -FLOW_LIMITS.total, FLOW_LIMITS.total)) err(`${f}.${k}`, "a whole number");
  if (Number.isInteger(g.floor) && Number.isInteger(g.cap) && g.cap < g.floor) err(`${f}.cap`, "at least the lowest total");
}
