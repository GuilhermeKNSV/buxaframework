import { rollText, flatText } from "./roll-plan.mjs";
import { actionChances } from "./groups.mjs";
import { spanOf } from "./flows.mjs";

/**
 * Rolling a dice group (board 119 A). Pure: builds Foundry roll text and reads results; the service rolls.
 * Owner 2026-12-13: no per-die explode / reroll / lowest face ("i never asked for any of that"); a value an older
 * item still stores is ignored.
 */

/** Foundry modifiers of one dice row: "cs>=5" when the group counts hits, "kh3" when only the best 3 count, or "". */
export function dieMods(entry, hitOn = null, keepN = null) {
  return Number.isInteger(hitOn) ? `cs>=${hitOn}` : Number.isInteger(keepN) ? `kh${keepN}` : "";
}

/**
 * One row's roll text with its behaviours put right after its dice ("2d6ro<=1x[Fire]+3"). A group of one row rolls it
 * unlabelled, like a single roll always did ("2d6+1"; a formula's steps ride along as its label).
 */
export function rowText(entry, r, hitOn = null, labelled = true, keepN = null) {
  const base = labelled ? rollText(entry, r) : bareText(entry, r);
  if (base === null || (entry.kind ?? "dice") !== "dice") return base;
  const mods = dieMods(entry, hitOn, keepN !== null && keepN < (r.count ?? 0) ? keepN : null);
  return mods ? base.replace(/(\d*d\d+)/, `$1${mods}`) : base;
}

function bareText(entry, r) {
  if (!r?.known) return null;
  const one = r.roll ? (r.steps ? `${r.roll}[${r.steps.replace(/[[\]]/g, "")}]` : r.roll) : `${r.count}d${r.faces}${flatText(r)}`;
  return entry.rollMode === "advantage" ? `{${one},${one}}kh` : entry.rollMode === "disadvantage" ? `{${one},${one}}kl` : one;
}

/** The lowest and highest the dice alone can show (no modifiers), and the modifiers. → { rawMin, rawMax, flat } */
export function rowSpan(entry, r, keepN = Infinity) {
  if ((entry.kind ?? "dice") !== "dice") return { rawMin: r.min ?? 0, rawMax: r.max ?? 0, flat: 0 };
  const n = Math.min(r.count ?? 0, keepN);
  return { rawMin: n, rawMax: n * (r.faces ?? 0), flat: r.flat ?? 0 };
}

const term = (v, label) => (v ? `${v < 0 ? " - " : " + "}${Math.abs(v)}${label ? `[${label}]` : ""}` : "");
const wrap = (t, mode) => (mode === "advantage" ? `{${t},${t}}kh` : mode === "disadvantage" ? `{${t},${t}}kl` : t);

/**
 * The rolls of one use of a group.
 * rows: [{ e, r, text }] (text: the row's roll text after category bonuses), post: { value, label },
 * extra: "2d6" more dice bought with "spend more" (or ""). → [{ formula, rawMin, rawMax, flat, label }]
 * "each" gives one roll per row (the equation added to each); every other mode gives one.
 */
export function groupRolls(group, rows, { post = { value: 0, label: "" }, extra = "" } = {}) {
  const pv = Math.floor(Number(post?.value) || 0);
  const add = term(pv, post?.label) + (extra ? ` + ${extra}` : "");
  const spans = rows.map((x) => rowSpan(x.e, x.r, group.combine === "keep" ? group.keepN ?? 1 : Infinity));
  const { min: exMin, max: exMax } = spanOf(extra);
  const mode = group.rollMode ?? "normal";
  if (group.combine === "each" && rows.length > 1) {
    return rows.map((x, i) => ({ formula: wrap(`${x.text}${add}`, mode), label: x.label, rawMin: spans[i].rawMin + exMin, rawMax: spans[i].rawMax + exMax, flat: spans[i].flat + pv }));
  }
  if (!rows.length) return extra || pv ? [{ formula: wrap(`${extra || "0"}${term(pv, post?.label)}`, mode), label: group.name, rawMin: exMin, rawMax: exMax, flat: pv }] : [];
  if (group.combine === "best" || group.combine === "worst") {
    const pool = rows.length > 1 ? `{${rows.map((x) => x.text).join(",")}}${group.combine === "best" ? "kh" : "kl"}` : rows[0].text;
    return [{ formula: wrap(`${pool}${add}`, mode), label: group.name, rawMin: Math.min(...spans.map((s) => s.rawMin)) + exMin, rawMax: Math.max(...spans.map((s) => s.rawMax)) + exMax, flat: spans[0].flat + pv }];
  }
  if (group.combine === "hits") {
    const n = rows.reduce((s, x) => s + ((x.e.kind ?? "dice") === "dice" ? (x.r.count ?? 0) : 0), 0);
    return [{ formula: wrap(`${rows.map((x) => x.text).join(" + ")}${add}`, mode), label: group.name, rawMin: 0, rawMax: n, flat: spans.reduce((s, x) => s + x.flat, 0) + pv, hits: true }];
  }
  const sum = rows.length > 1 ? rows.map((x) => `(${x.text})`).join(" + ") : rows[0].text;
  return [{ formula: wrap(`${sum}${add}`, mode), label: group.name, rawMin: spans.reduce((s, x) => s + x.rawMin, 0) + exMin, rawMax: spans.reduce((s, x) => s + x.rawMax, 0) + exMax, flat: spans.reduce((s, x) => s + x.flat, 0) + pv }];
}

/** Did the roll win? total vs a number (at least) or the target's counter roll (ties as the group says). → true | false | null */
export function outcomeOf(total, against, counterTotal = null) {
  if (!against || against.kind === "none") return null;
  if (against.kind === "number") return total >= (against.value ?? 0);
  if (!Number.isFinite(counterTotal)) return null;
  if (total === counterTotal) return against.tie === "user";
  return total > counterTotal;
}

/** How far over (or under, negative) what it was rolled against the total is; null without a test. */
export function marginOf(total, against, counterTotal = null) {
  if (against?.kind === "number") return total - (against.value ?? 0);
  return against?.kind === "target" && Number.isFinite(counterTotal) ? total - counterTotal : null;
}

/**
 * Does a trigger fire? o: { total, raw, rawMin, rawMax, flat, won, margin, match }. basis "raw": the dice alone (modifiers ignored),
 * "total": with modifiers. Max / min compare with the highest / lowest that basis can show (an exploding die above
 * max still counts as max).
 */
export function fires(t, o) {
  if (t.on === "wins") return o.won === true;
  if (t.on === "loses") return o.won === false;
  if (t.on === "beats") return o.won === true && (o.margin ?? 0) >= t.from;
  if (t.on === "fails") return o.won === false && -(o.margin ?? 0) >= t.from;
  if (t.on === "match") return (o.match ?? 0) >= t.from;
  const total = t.basis === "total";
  const v = total ? o.total : o.raw;
  if (t.on === "max") return v >= (total ? o.rawMax + o.flat : o.rawMax);
  if (t.on === "min") return v <= (total ? o.rawMin + o.flat : o.rawMin);
  if (t.on === "exact") return v === t.from;
  if (t.on === "range") return v >= t.from && v <= t.to;
  return false;
}

/**
 * What a fired trigger does (owner 2026-12-13: "8 raw → 50% bleeding, or 50% heavy bleeding / 50% bleeding").
 * pick "all": each action happens on its own chance. pick "one": one d100 picks at most one action, each taking
 * its chance of the 100 (what is left over is nothing). rand() → [0, 1). → [action]
 */
export function chosenActions(t, rand = Math.random) {
  const acts = t.do ?? [];
  const pct = actionChances(t);
  if (t.pick !== "one") return acts.filter((a, i) => pct[i] >= 100 || rand() * 100 < pct[i]);
  let r = rand() * 100;
  for (const [i, a] of acts.entries()) { if (r < pct[i]) return [a]; r -= pct[i]; }
  return [];
}

/** The dice alone of a rolled total (the total less what was added to the dice). */
export const rawOf = (total, roll) => total - (roll.flat ?? 0);

/** What comes next after a group: [{ group, lasts }] from its `then` and from "offer" triggers that fired (no repeats). */
export function nextOffers(group, { won = null, fired = [] } = {}) {
  const out = [];
  const add = (id, lasts) => { if (id && id !== group.id && !out.some((o) => o.group === id)) out.push({ group: id, lasts: lasts ?? "turn" }); };
  for (const t of group.then ?? []) {
    if (t.when === "always" || (t.when === "wins" && won === true) || (t.when === "loses" && won === false) || (t.when === "trigger" && fired.length)) add(t.group, t.lasts);
  }
  for (const tr of fired) for (const a of tr.do ?? []) if (a.kind === "offer") add(a.group, "turn");
  return out;
}

/** "Spend more" dice: n points of upTo.dice ("1d6" × 3 → "3d6"). */
export function extraDice(upTo, n) {
  if (!upTo || !(n > 0)) return "";
  const [c, f] = String(upTo.dice ?? "1d6").split("d").map(Number);
  return `${c * n}d${f}`;
}

/** Is a group used up for this turn? perTurn 0 = no limit. used: { key, count } stored on the item; key: this turn's id. */
export const turnLimitReached = (group, used, key) => group.perTurn > 0 && used?.key === key && (used.count ?? 0) >= group.perTurn;
