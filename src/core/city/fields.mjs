import { isPlainObject } from "../deep.mjs";

/**
 * The kinds of value a city keeps (docs/CITY_PLAN.md). Everything configurable in a city is a list of fields; reading,
 * checking and drawing all follow the field's `t`, so a new part never needs its own reader or its own form.
 *
 * t: "int" | "num" { min, max, def } · "flip" { def } · "pick" { of, def } · "text" { max } · "formula" { def } ·
 *    "every" (days between two times) · "group" { side } · "kind" · "skill" (an NPC proficiency id) · "rules" (rule ids) ·
 *    "thing" (one item or coin) · "lines" (things with amounts) · "options" (bills to choose between) · "needs" ·
 *    "rows" { of: [fields] }
 *
 * thing: { kind: "item", uuid, name, img, type } | { kind: "coin", coin }      line: a thing with id and n
 * need:  { type: "skill", skill, level } | { type: "actor", uuid, name, img } | { type: "kind", kind, n }
 */
export const LIMITS = Object.freeze({ list: 200, rows: 24, name: 80, text: 4000, amount: 1e9, days: 3650 });
export const ID = /^[A-Za-z0-9_-]{1,40}$/;
export const str = (v, max = LIMITS.name) => (typeof v === "string" ? v.slice(0, max) : "");
export const idOf = (v) => (typeof v === "string" && ID.test(v) ? v : "");
export const isHex = (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
/** Amounts keep two decimals: half a ration a day is fine, 0.30000000000000004 is not. */
export const round = (n) => { const r = Math.round((Number(n) + Number.EPSILON) * 100) / 100; return Object.is(r, -0) ? 0 : r; };
export const num = (v, min, max, def) => { const n = v === null || v === undefined || v === "" ? NaN : Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };

/** A list whose entries all have their own id; what cannot be read is left out. */
export function list(raw, read, max = LIMITS.list) {
  const out = [];
  const seen = new Set();
  for (const r of Array.isArray(raw) ? raw : []) {
    if (!isPlainObject(r) || !idOf(r.id) || seen.has(r.id)) continue;
    const v = read(r);
    if (!v) continue;
    seen.add(r.id);
    out.push({ id: r.id, ...v });
    if (out.length >= max) break;
  }
  return out;
}

export function readThing(v) {
  if (!isPlainObject(v)) return null;
  if (v.kind === "coin") return idOf(v.coin) ? { kind: "coin", coin: v.coin } : null;
  if (v.kind !== "item" || typeof v.uuid !== "string" || !v.uuid) return null;
  return { kind: "item", uuid: v.uuid.slice(0, 300), name: str(v.name, 200) || "?", img: str(v.img, 500), type: str(v.type, 60) };
}
export const sameThing = (a, b) => Boolean(a && b) && a.kind === b.kind && (a.kind === "coin" ? a.coin === b.coin : a.uuid === b.uuid);
const readLine = (r) => { const t = readThing(r); return t ? { ...t, n: round(num(r.n, 0, LIMITS.amount, 1)) } : null; };
const readLines = (raw) => list(raw, readLine, LIMITS.rows);
const readOptions = (raw) => list(raw, (r) => ({ lines: readLines(r.lines) }), 6);

export function readNeed(r) {
  if (r.type === "skill") return { type: "skill", skill: idOf(r.skill), level: Math.round(num(r.level, 0, 9999, 1)) };
  if (r.type === "actor" && typeof r.uuid === "string" && r.uuid) return { type: "actor", uuid: r.uuid.slice(0, 300), name: str(r.name, 200) || "?", img: str(r.img, 500) };
  if (r.type === "kind") return { type: "kind", kind: idOf(r.kind), n: Math.round(num(r.n, 1, 999, 1)) };
  return null;
}

const READ = {
  int: (f, v) => Math.round(num(v, f.min ?? 0, f.max ?? LIMITS.amount, f.def ?? 0)),
  num: (f, v) => round(num(v, f.min ?? 0, f.max ?? LIMITS.amount, f.def ?? 0)),
  flip: (f, v) => (typeof v === "boolean" ? v : f.def === true),
  pick: (f, v) => (f.of.includes(v) ? v : f.def ?? f.of[0]),
  text: (f, v) => str(v, f.max ?? LIMITS.text),
  formula: (f, v) => (typeof v === "string" ? v.slice(0, 400) : f.def ?? "1"),
  every: (f, v) => Math.round(num(v, 1, LIMITS.days, f.def ?? 1)),
  group: (_f, v) => idOf(v), kind: (_f, v) => idOf(v), skill: (_f, v) => idOf(v),
  rules: (_f, v) => [...new Set((Array.isArray(v) ? v : []).filter((x) => idOf(x)))].slice(0, LIMITS.list),
  thing: (_f, v) => readThing(v),
  lines: (_f, v) => readLines(v),
  options: (_f, v) => readOptions(v),
  needs: (_f, v) => list(v, readNeed, LIMITS.rows),
  rows: (f, v) => list(v, (r) => readFields(f.of, r), LIMITS.rows)
};
/** Every field of a part or a row, checked, with its default when it says nothing. */
export function readFields(fields, raw) {
  const v = isPlainObject(raw) ? raw : {};
  return Object.fromEntries(fields.map((f) => [f.k, READ[f.t](f, v[f.k])]));
}
