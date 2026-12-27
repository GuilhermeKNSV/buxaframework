import { parseFormula, evaluate } from "../formula/formula.mjs";
import { isThing } from "./convert.mjs";
import { round, sameThing } from "./fields.mjs";

/** The sums of production. ctx: { level(uuid, skillId), resolve(uuid) → fn(ref) | null, econ } */
const cache = new Map();
function parsed(text) {
  if (!cache.has(text)) { if (cache.size > 300) cache.clear(); const p = parseFormula(text); cache.set(text, p.ok ? p.ast : null); }
  return cache.get(text);
}
/** A production formula for one person (or for nobody: the group itself). Never below zero. */
export function amountFor(text, uuid, ctx) {
  const ast = parsed(text);
  if (!ast) return 0;
  const own = uuid ? ctx.resolve(uuid) : null;
  try { const v = evaluate(ast, (ref) => (ref.kind === "w" ? (uuid ? ctx.level(uuid, ref.id) : 0) : Number(own?.(ref)) || 0)); return Number.isFinite(v) ? Math.max(0, v) : 0; } catch { return 0; }
}
/** What one person brings in on a production row, before the group's bonuses. */
export function yieldOf(row, person, ctx) {
  const lvl = row.skill ? ctx.level(person.uuid, row.skill) : 0;
  if (row.skill && lvl < row.min) return 0;
  const n = amountFor(row.amount, person.uuid, ctx);
  const above = row.skill ? Math.max(0, lvl - row.min) : 0;
  return round(row.eachAs === "flat" ? n + row.each * above : n * (1 + (row.each * above) / 100));
}
const things = (a, b) => sameThing(a, b) || (a?.kind === "item" && b?.kind === "item" && isThing({ keys: [a.uuid], name: a.name, type: a.type }, b));
/** The bonuses that reach a production. → { percent, flat } */
export function bonusOf(bonuses, groupId, what) {
  const all = bonuses.filter((b) => b.to === "all" || (b.to === "group" ? b.group === groupId : things(b.what, what)));
  const sum = (as) => all.filter((b) => b.as === as).reduce((s, b) => s + b.n, 0);
  return { percent: sum("percent"), flat: sum("flat") };
}
/** One production row of a group. people: the active ones there. */
export function rowYield(row, { group, people, bonuses, ctx }) {
  const each = row.how === "person" ? people.map((p) => ({ id: p.id, qty: p.qty, n: yieldOf(row, p, ctx) })) : [];
  const base = round(row.how === "group" ? amountFor(row.amount, null, ctx) : each.reduce((s, p) => s + p.n * p.qty, 0));
  const b = bonusOf(bonuses, group.id, row.what);
  // A field nobody works brings nothing, however good the bonus.
  return { row: row.id, what: row.what, base, ...b, n: base > 0 ? round(Math.max(0, (base + b.flat) * (1 + b.percent / 100))) : 0, every: row.every, store: row.store, people: each };
}
