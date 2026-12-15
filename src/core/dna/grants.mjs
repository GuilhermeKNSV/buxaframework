import { isPlainObject } from "../deep.mjs";
import { setActive, forget, fits } from "./dna.mjs";
import { scopeErrors } from "../items/scope.mjs";

/**
 * DNA grants on items and skills (ADR 0017 phase 2; owner brief 2026-11-28 §8, §11). Pure.
 *
 * rules.dnaGrants: [{ id, dna: uuid, mode: "give" | "evolve", from?: uuid (evolve: the DNA it grows out of),
 *   lasts: "permanent" | "equipped" | "carried" | "turns" | "form" (board 95: while the form is on), turns?: 1-99, activate: "no" | "empty" | "replace", field?: id }]
 * - give + permanent: on use, the character owns it for good (a source { kind: "permanent" }).
 * - give + equipped / carried: owned while the item is worn / carried (source { kind: "item", from: itemId:grantId });
 *   it goes when the last source goes, never when another (permanent, GM) source still holds it.
 * - give + turns: on use, owned for N of the character's turns (source { kind: "timed", left: N }).
 * - activate: put it in a field it fits (the one named, else the first): "empty" only when that field is empty,
 *   "replace" always; a temporary one remembers what was there (fallback) and puts it back when it ends.
 * - evolve: on use, a character owning `from` gets `dna` instead (same fields active, same sources); permanent.
 * - take (2026-12-12, a cure): on use, the character loses `dna` for good, whatever holds it; its fields get back
 *   what a temporary source remembered, else they empty.
 * - groups?: [groupId] — on-use rows run only when one of these dice groups is used (core/items/scope).
 *
 * DNA flag sources: { [dnaItemId]: [{ id, kind: "gm" | "permanent" | "item" | "timed", from?, left?, field?, fallback? }] }
 */
export const GRANT_MODES = Object.freeze(["give", "evolve", "take"]);
export const GRANT_LASTS = Object.freeze(["permanent", "equipped", "carried", "turns", "form"]);
export const GRANT_ACTIVATE = Object.freeze(["no", "empty", "replace"]);
const ID = /^[A-Za-z0-9_-]{1,40}$/;
const okUuid = (v) => typeof v === "string" && v.length > 0 && v.length <= 300;

export const newDnaGrant = (id) => ({ id, dna: "", mode: "give", lasts: "permanent", activate: "no", field: "" });

/** Checks rules.dnaGrants. err(field, message). */
export function validateDnaGrants(rules, err) {
  const list = rules.dnaGrants;
  if (list === undefined || list === null) return;
  if (!Array.isArray(list) || list.length > 12) return err("dnaGrants", "up to 12 DNA rows");
  list.forEach((g, i) => {
    const f = `dnaGrants.${i}`;
    if (!isPlainObject(g) || !ID.test(g.id ?? "")) return err(`${f}.id`, "a row id");
    if (!okUuid(g.dna)) err(`${f}.dna`, "pick a DNA");
    if (!GRANT_MODES.includes(g.mode)) err(`${f}.mode`, "give, evolve or take");
    if (g.mode === "take" && g.lasts !== "permanent") err(`${f}.lasts`, "taking a DNA is for good");
    scopeErrors(g, f, err);
    if (!GRANT_LASTS.includes(g.lasts)) err(`${f}.lasts`, "for good, while worn, while carried, for some turns or while the form is on");
    if (g.mode === "evolve" && !okUuid(g.from)) err(`${f}.from`, "pick the DNA it evolves from");
    if (g.mode === "evolve" && g.lasts !== "permanent") err(`${f}.lasts`, "an evolution is for good");
    if (g.lasts === "turns" && !(Number.isInteger(g.turns) && g.turns >= 1 && g.turns <= 99)) err(`${f}.turns`, "1 to 99 turns");
    if (!GRANT_ACTIVATE.includes(g.activate ?? "no")) err(`${f}.activate`, "no, if empty, or replace");
    if (g.field && !ID.test(g.field)) err(`${f}.field`, "a DNA field");
  });
}

/** Grants that run when the item is used (for good, or for some turns; evolutions and takes are for good). */
export const useGrants = (rules) => (rules?.dnaGrants ?? []).filter((g) => g.lasts === "permanent" || g.lasts === "turns");

/**
 * Take a DNA away for good (a cure): every source goes, every field it holds gets back a remembered fallback that is
 * still owned, else empties. ownedIds: ids on the actor. → { dna, restored: [{ field, itemId|null }] }
 */
export function takeOut(dna, itemId, ownedIds) {
  const owned = new Set(ownedIds.filter((x) => x !== itemId));
  const sources = dna.sources[itemId] ?? [];
  const restored = [];
  const active = { ...dna.active };
  for (const [field, id] of Object.entries(dna.active)) {
    if (id !== itemId) continue;
    const back = sources.find((s) => s.field === field && s.fallback && owned.has(s.fallback))?.fallback ?? null;
    if (back) active[field] = back; else delete active[field];
    restored.push({ field, itemId: back });
  }
  return { dna: forget({ ...dna, active }, itemId), restored };
}
/** Grants that hold while the item is worn / carried. */
export const heldGrants = (rules) => (rules?.dnaGrants ?? []).filter((g) => g.mode === "give" && (g.lasts === "equipped" || g.lasts === "carried" || g.lasts === "form"));

/** The field a grant activates in: the one named if it fits, else the first field the DNA fits that exists. */
function fieldFor(grant, dnaRules, fieldIds) {
  if (grant.field && fits(dnaRules, grant.field) && fieldIds.includes(grant.field)) return grant.field;
  return (dnaRules?.dna?.fields ?? []).find((f) => fieldIds.includes(f)) ?? null;
}

/**
 * Add one source for an owned DNA and maybe make it active. dna: readDna · itemId: the owned DNA item ·
 * source: { id, kind, from?, left? } · ctx: { dnaRules, fieldIds, grant } → { dna, activated: fieldId | null }
 */
export function addSource(dna, itemId, source, { dnaRules, fieldIds, grant }) {
  const list = (dna.sources[itemId] ?? []).filter((s) => s.id !== source.id);
  let next = { ...dna, sources: { ...dna.sources, [itemId]: [...list, source] } };
  const mode = grant?.activate ?? "no";
  const field = mode === "no" ? null : fieldFor(grant, dnaRules, fieldIds);
  if (!field || (mode === "empty" && next.active[field])) return { dna: next, activated: null };
  if (next.active[field] === itemId) return { dna: next, activated: null };
  const prev = next.active[field] ?? null;
  const r = setActive(next, field, itemId, { rulesOf: () => dnaRules });
  if (!r.ok) return { dna: next, activated: null };
  // A temporary activation remembers what was there, to put it back when it ends.
  const temp = source.kind === "item" || source.kind === "timed";
  const sources = { ...r.dna.sources, [itemId]: r.dna.sources[itemId].map((s) => (s.id === source.id && temp ? { ...s, field, fallback: prev } : s)) };
  next = { ...r.dna, sources };
  return { dna: next, activated: field };
}

/**
 * Remove sources (by id) everywhere. A DNA left with no source at all, that only ever had temporary ones, is no
 * longer owned (→ removeIds). A field a temporary source activated goes back to its fallback when still owned.
 * ownedIds: ids still on the actor. → { dna, removeIds: [itemId], restored: [{ field, itemId|null }] }
 */
export function endSources(dna, ids, ownedIds) {
  const gone = new Set(ids);
  const owned = new Set(ownedIds);
  let next = { ...dna, sources: { ...dna.sources }, active: { ...dna.active } };
  const removeIds = [];
  const restored = [];
  for (const [itemId, list] of Object.entries(dna.sources)) {
    const ending = list.filter((s) => gone.has(s.id));
    if (!ending.length) continue;
    const left = list.filter((s) => !gone.has(s.id));
    next.sources[itemId] = left;
    for (const s of ending) {
      if (!s.field || next.active[s.field] !== itemId) continue;
      // Still held by another source: it stays where it is.
      if (left.length) continue;
      const back = s.fallback && owned.has(s.fallback) && s.fallback !== itemId ? s.fallback : null;
      if (back) next.active[s.field] = back; else delete next.active[s.field];
      restored.push({ field: s.field, itemId: back });
    }
    if (!left.length) { removeIds.push(itemId); next = forget(next, itemId); }
  }
  return { dna: next, removeIds, restored };
}

/** One of the character's turns ended: timed sources count down. → { dna, ended: [sourceId] } */
export function tickTurns(dna) {
  const ended = [];
  const sources = {};
  for (const [itemId, list] of Object.entries(dna.sources)) {
    sources[itemId] = list.map((s) => {
      if (s.kind !== "timed") return s;
      const left = (Number(s.left) || 0) - 1;
      if (left <= 0) ended.push(s.id);
      return { ...s, left };
    });
  }
  return { dna: { ...dna, sources }, ended };
}

/**
 * The held sources an actor should have now, from its items' grants. items: [{ id, rules, equipped, quantity, formOn }]
 * → [{ sourceId, grant, dnaUuid }] (sourceId = `${itemId}:${grantId}`)
 */
export function wantedHeld(items) {
  const out = [];
  for (const it of items) {
    if (!(it.quantity > 0)) continue;
    for (const g of heldGrants(it.rules)) {
      if (g.lasts === "equipped" && !it.equipped) continue;
      if (g.lasts === "form" && !it.formOn) continue;
      out.push({ sourceId: `${it.id}:${g.id}`, grant: g, dnaUuid: g.dna });
    }
  }
  return out;
}

/** Held sources currently recorded (kind "item"), by id. */
export function heldNow(dna) {
  const out = new Map();
  for (const [itemId, list] of Object.entries(dna.sources)) for (const s of list) if (s.kind === "item") out.set(s.id, itemId);
  return out;
}

/**
 * Evolve: the DNA item that came from `fromUuid` becomes the one from `toUuid` — same fields, same sources.
 * originOf(itemId) → uuid · newId: the new DNA item's id → { dna, oldId } | null when the character lacks `from`.
 */
export function evolveIn(dna, ownedIds, originOf, fromUuid, newId) {
  const oldId = ownedIds.find((id) => originOf(id) === fromUuid);
  if (!oldId) return null;
  const active = Object.fromEntries(Object.entries(dna.active).map(([f, id]) => [f, id === oldId ? newId : id]));
  const sources = { ...dna.sources, [newId]: [...(dna.sources[newId] ?? []), ...(dna.sources[oldId] ?? [{ id: `evo${oldId}`, kind: "permanent" }])] };
  delete sources[oldId];
  return { dna: { ...dna, active, sources }, oldId };
}
