import { isPlainObject } from "../deep.mjs";
import { readFields } from "./fields.mjs";
import { rowYield } from "./yields.mjs";

/**
 * What a group in a city can do (docs/CITY_PLAN.md). One entry per part; a group (or a building type) switches on only
 * the ones it wants. To add something new to the game (a shop that earns with luck, a guard post), add an entry here:
 * its fields draw its configuration, its facts draw the card, the tooltip and the map label, and its hooks say what it
 * does when a day passes. Nothing else has to know it exists.
 *
 * part: { id, side: "town" | "store", on: "both" | "kind" (only building types have it), fields, facts(v, h) → [fact],
 *   lands(v, { group, people, bonuses, ctx }) → [{ what, n, every, store, … }]   production, first in the day
 *   turns(v) → [{ every, times (0: as often as it can), take, give, store }]      something into something else, after it
 *   asks(v, { heads }) → [{ every, times, options, instead? }]                     bills, last
 *   bonuses(v) → [{ to, group, what, n, as }]                                      on everybody's production }
 * fact: { k (words: BUXA.City.Fact.<k>), d (their numbers and names), lines | options (things to draw), every, tone }
 * h: names for facts { person(formula), skill(id), kind(id), group(id), rule(id), thing(t), needs([need]) } → text
 */
const every = { k: "every", t: "every", def: 1 };
const signed = (n, as) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)}${as === "percent" ? "%" : ""}`;
const full = (options) => options.filter((o) => o.lines.length);

export const PARTS = Object.freeze([
  { id: "people", side: "town", on: "both", fields: [
    { k: "max", t: "int", max: 9999 }, { k: "move", t: "pick", of: ["players", "gm"], def: "players" }, { k: "counts", t: "flip", def: true }, { k: "needs", t: "needs", only: ["skill", "actor"] }
  ],
    facts: (v, h) => [v.max > 0 && { k: "max", d: { n: v.max } }, v.needs.length && { k: "needs", d: { needs: h.needs(v.needs) } }, v.move === "gm" && { k: "gmMoves" }, !v.counts && { k: "uncounted" }] },
  { id: "housing", side: "town", on: "both", fields: [{ k: "add", t: "int", max: 9999, def: 2 }],
    facts: (v) => [v.add > 0 && { k: "housing", d: { n: v.add }, tone: "good" }] },
  { id: "makes", side: "town", on: "both", fields: [{ k: "rows", t: "rows", of: [
    { k: "what", t: "thing" }, { k: "how", t: "pick", of: ["person", "group"], def: "person" }, { k: "amount", t: "formula", def: "1" }, every,
    { k: "skill", t: "skill" }, { k: "min", t: "int", max: 9999, def: 0, when: "skill" }, { k: "each", t: "num", max: 9999, def: 0, when: "skill" }, { k: "eachAs", t: "pick", of: ["percent", "flat"], def: "percent", when: "skill" },
    { k: "store", t: "group", side: "store" }
  ] }],
    facts: (v, h) => v.rows.filter((r) => r.what).map((r) => ({ k: r.how === "group" ? "makes" : "makesEach", d: { what: h.thing(r.what), n: h.person(r.amount), skill: r.skill ? h.skill(r.skill) : "", min: r.min, each: signed(r.each, r.eachAs) }, more: r.skill ? [{ k: "gate", d: { skill: h.skill(r.skill), n: r.min } }, r.each > 0 && { k: "above", d: { n: signed(r.each, r.eachAs) } }].filter(Boolean) : [], every: r.every, tone: "good" })),
    lands: (v, w) => v.rows.filter((r) => r.what).map((r) => rowYield(r, w)) },
  { id: "turns", side: "town", on: "both", fields: [every, { k: "times", t: "int", max: 9999, def: 1 }, { k: "take", t: "lines" }, { k: "give", t: "lines" }, { k: "store", t: "group", side: "store" }],
    facts: (v) => (v.take.length && v.give.length ? [{ k: "turns", lines: v.take, into: v.give, every: v.every }] : []),
    turns: (v) => (v.take.length && v.give.length ? [v] : []) },
  { id: "bonus", side: "town", on: "both", fields: [{ k: "rows", t: "rows", of: [
    { k: "to", t: "pick", of: ["all", "group", "thing"], def: "all" }, { k: "group", t: "group", side: "town", when: "to:group" }, { k: "what", t: "thing", when: "to:thing" },
    { k: "n", t: "num", min: -9999, max: 9999, def: 10 }, { k: "as", t: "pick", of: ["percent", "flat"], def: "percent" }
  ] }],
    facts: (v, h) => v.rows.filter((r) => r.n).map((r) => ({ k: r.to === "all" ? "bonusAll" : "bonusTo", d: { n: signed(r.n, r.as), to: r.to === "group" ? h.group(r.group) : h.thing(r.what) }, tone: r.n > 0 ? "good" : "bad" })),
    bonuses: (v) => v.rows },
  { id: "upkeep", side: "town", on: "both", fields: [every, { k: "options", t: "options" }],
    facts: (v) => (full(v.options).length ? [{ k: "upkeep", options: full(v.options), every: v.every }] : []),
    asks: (v) => (full(v.options).length ? [{ every: v.every, times: 1, options: v.options }] : []) },
  { id: "feeds", side: "town", on: "both", fields: [{ k: "mode", t: "pick", of: ["add", "instead"], def: "add" }, every, { k: "options", t: "options" }],
    facts: (v) => (full(v.options).length ? [{ k: v.mode === "instead" ? "feedsInstead" : "feeds", options: full(v.options), every: v.every }] : []),
    asks: (v, w) => (full(v.options).length ? [{ every: v.every, times: w.heads, options: v.options, instead: v.mode === "instead" }] : []) },
  { id: "building", side: "town", on: "kind", fields: [{ k: "options", t: "options" }, { k: "limit", t: "int", max: 999 }, { k: "needs", t: "needs", only: ["kind", "skill", "actor"] }, { k: "unlocks", t: "rules" }, { k: "up", t: "kind" }],
    facts: (v, h) => [v.limit > 0 && { k: "limit", d: { n: v.limit } }, v.needs.length && { k: "needs", d: { needs: h.needs(v.needs) } }, v.unlocks.length && { k: "unlocks", d: { rules: v.unlocks.map(h.rule).filter(Boolean).join(", ") } }, v.up && { k: "up", d: { to: h.kind(v.up) } }] },
  { id: "doors", side: "store", on: "both", fields: [{ k: "put", t: "pick", of: ["players", "gm"], def: "players" }, { k: "take", t: "pick", of: ["players", "gm"], def: "players" }],
    facts: (v) => [v.put === "gm" && { k: "gmPuts" }, v.take === "gm" && { k: "gmTakes" }] }
]);
export const partOf = (id) => PARTS.find((p) => p.id === id) ?? null;
export const partsFor = (side, onKind = false) => PARTS.filter((p) => p.side === side && (onKind || p.on !== "kind"));

/** The saved parts of a group or a type: { [id]: { on, ...fields } }. A part this version does not know is kept as it is. */
export function readParts(raw) {
  const out = {};
  for (const [id, v] of Object.entries(isPlainObject(raw) ? raw : {})) {
    const p = partOf(id);
    if (!p) { if (isPlainObject(v)) out[id] = v; continue; }
    out[id] = { on: v?.on !== false, ...readFields(p.fields, v) };
  }
  return out;
}
/** A part as it starts when it is switched on. */
export const newPart = (id) => ({ on: true, ...readFields(partOf(id).fields, {}) });

/** Everything a group (or a type) does, in the order of the registry. */
export const factsOf = (parts, h) => PARTS.filter((p) => parts[p.id]?.on && p.facts).flatMap((p) => p.facts(parts[p.id], h).filter(Boolean).map((f) => ({ part: p.id, ...f })));
