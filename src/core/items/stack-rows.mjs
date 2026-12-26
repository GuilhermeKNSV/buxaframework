/**
 * Stacks on items and skills (board 68 C, owner 2026-11-21): one ordered list of rows, read top to bottom when the
 * item is used. Pure.
 *
 * rules.stacks = [row]
 *   { id, kind: "need", who, uuid, cmp: "min" | "exact" | "max", n, ifNot: "block" | "skip" }
 *       checked before anything is spent: "block" = the item cannot be used; "skip" = it works, the rows after this
 *       one do not run
 *   { id, kind: "take", who, uuid, n }               use up n stacks (0 = all of them)
 *   { id, kind: "give", who, uuid, n, chance, on }   give n stacks; chance 1..100 %; on "use" | "hit" | "win" (when the
 *       dice group rolled wins its test; 2026-12-12)
 *   groups?: [groupId] (2026-12-12) — the row runs only when one of these dice groups is used (core/items/scope).
 *   { id, kind: "if", who, uuid, cmp, n, then }      then: { kind: "damage", formula, per } (an extra roll, × the
 *       stacks when per) | { kind: "give", uuid, n } | { kind: "take" } (use them all up)
 *   who: "user" | "target" (the first targeted token)
 *   showOnly: true (owner 2026-11-29) — the row is listed on the item but Buxa never runs or checks it.
 * "On hit" means when the GM presses Apply on the chat card (the table decides the hit); the chance is rolled then.
 */
import { scopeErrors } from "./scope.mjs";

export const ROW_KINDS = Object.freeze(["need", "take", "give", "if"]);
export const ROW_LIMIT = 16;
const WHO = ["user", "target"];
const CMP = ["min", "exact", "max"];
const DICE = /^\s*\d{0,3}d\d{1,4}(\s*[+-]\s*\d{1,4})?\s*$/i;
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const hasUuid = (v) => typeof v === "string" && v.length > 0;

export function newRow(id, kind) {
  if (kind === "need") return { id, kind, who: "user", uuid: "", cmp: "min", n: 1, ifNot: "block" };
  if (kind === "take") return { id, kind, who: "user", uuid: "", n: 1 };
  if (kind === "give") return { id, kind, who: "target", uuid: "", n: 1, chance: 100, on: "hit" };
  return { id, kind: "if", who: "target", uuid: "", cmp: "min", n: 3, then: { kind: "damage", formula: "1d6", per: true } };
}

/** Problems as "stacks[i].field: message". Missing list = none. */
export function stackRowErrors(rows) {
  if (rows === undefined) return [];
  if (!Array.isArray(rows)) return ["stacks: a list"];
  const out = [];
  if (rows.length > ROW_LIMIT) out.push(`stacks: at most ${ROW_LIMIT}`);
  rows.forEach((r, i) => {
    const f = `stacks[${i}]`;
    if (!(typeof r?.id === "string" && r.id)) out.push(`${f}.id: missing`);
    if (!ROW_KINDS.includes(r?.kind)) return out.push(`${f}.kind: needs, use up, give or if`);
    if (!WHO.includes(r.who)) out.push(`${f}.who: user or target`);
    if (r.showOnly !== undefined && typeof r.showOnly !== "boolean") out.push(`${f}.showOnly: on or off`);
    if (!hasUuid(r.uuid)) out.push(`${f}.uuid: pick a stack`);
    scopeErrors(r, f, (path, m) => out.push(`${path}: ${m}`));
    if (r.kind === "need" || r.kind === "if") {
      if (!CMP.includes(r.cmp)) out.push(`${f}.cmp: at least, exactly or at most`);
      if (!isInt(r.n, 0, 9999)) out.push(`${f}.n: 0 to 9999`);
    }
    if (r.kind === "need" && !["block", "skip"].includes(r.ifNot)) out.push(`${f}.ifNot: can't be used, or works without the rest`);
    if (r.kind === "take" && !isInt(r.n, 0, 9999)) out.push(`${f}.n: 0 (all) to 9999`);
    if (r.kind === "give") {
      if (!isInt(r.n, 1, 9999)) out.push(`${f}.n: 1 to 9999`);
      if (!isInt(r.chance, 1, 100)) out.push(`${f}.chance: 1 to 100 %`);
      if (!["use", "hit", "win"].includes(r.on)) out.push(`${f}.on: on use, on hit or on a win`);
    }
    if (r.kind === "if") {
      const t = r.then;
      if (!["damage", "give", "take"].includes(t?.kind)) out.push(`${f}.then: what happens`);
      else if (t.kind === "damage" && !DICE.test(t.formula ?? "")) out.push(`${f}.then.formula: dice like 1d6`);
      else if (t.kind === "give" && (!hasUuid(t.uuid) || !isInt(t.n, 1, 9999))) out.push(`${f}.then.uuid: pick what it gives`);
    }
  });
  return out;
}

export const compare = (cmp, have, n) => (cmp === "exact" ? have === n : cmp === "max" ? have <= n : have >= n);

/**
 * The needs, before anything is spent. count(who, uuid) → number | null (null: no such actor, e.g. no target).
 * → { ok: true, until } (rows from index `until` on are skipped) | { ok: false, row, have }
 */
export function checkNeeds(rows, count) {
  const list = Array.isArray(rows) ? rows : [];
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (r.kind !== "need" || r.showOnly) continue;
    const have = count(r.who, r.uuid);
    if (have !== null && compare(r.cmp, have, r.n)) continue;
    if (r.ifNot === "skip") return { ok: true, until: i };
    return { ok: false, row: r, have: have ?? 0 };
  }
  return { ok: true, until: list.length };
}

/** A chance roll (1..100 from d100) against the row's chance. */
export const chanceHits = (chance, d100) => !(chance < 100) || d100 <= chance;

/** The extra roll of an "if … → + damage" row: "1d6" × 3 stacks → "3d6" (per), else as written. */
export function ifDamageFormula(formula, per, stacks) {
  const m = /^\s*(\d{0,3})d(\d{1,4})(\s*[+-]\s*\d{1,4})?\s*$/i.exec(String(formula ?? ""));
  if (!m || !per) return String(formula ?? "");
  const n = Number(m[1] || 1) * Math.max(1, stacks);
  return `${n}d${m[2]}${(m[3] ?? "").replace(/\s+/g, "")}`;
}

/** What the item's card says it does with stacks (the sheet's "gives" lines). nameOf(uuid) → name */
export function rowWords(r, { L, F, nameOf }) {
  const name = nameOf(r.uuid) ?? "?";
  const who = L(`BUXA.ItemStacks.Says.Who.${r.who}`);
  if (r.kind === "need") return F(`BUXA.ItemStacks.Says.need.${r.cmp}`, { n: r.n, name, who });
  if (r.kind === "take") return r.n ? F("BUXA.ItemStacks.Says.take", { n: r.n, name, who }) : F("BUXA.ItemStacks.Says.takeAll", { name, who });
  if (r.kind === "give") return F(r.chance < 100 ? "BUXA.ItemStacks.Says.giveChance" : "BUXA.ItemStacks.Says.give", { n: r.n, name, who, chance: r.chance, on: L(`BUXA.ItemStacks.On.${r.on}`) });
  const cond = F(`BUXA.ItemStacks.Says.if.${r.cmp}`, { n: r.n, name, who: L(`BUXA.ItemStacks.Says.Has.${r.who}`) });
  const t = r.then ?? {};
  const then = t.kind === "damage" ? F(t.per ? "BUXA.ItemStacks.Says.thenDamagePer" : "BUXA.ItemStacks.Says.thenDamage", { formula: t.formula })
    : t.kind === "give" ? F("BUXA.ItemStacks.Says.thenGive", { n: t.n, name: nameOf(t.uuid) ?? "?" }) : L("BUXA.ItemStacks.Says.thenTake");
  return `${cond}: ${then}`;
}
