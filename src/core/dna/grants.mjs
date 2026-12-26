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
  let next = dna;
  const restored = [];
  const fields = new Set([...Object.keys(dna.active).filter((f) => dna.active[f] === itemId), ...(dna.sources[itemId] ?? []).map((s) => s.field).filter(Boolean)]);
  for (const field of fields) {
    const back = (dna.sources[itemId] ?? []).find((s) => s.field === field && s.fallback && owned.has(s.fallback))?.fallback ?? null;
    if (dna.active[field] === itemId) restored.push({ field, itemId: back });
    next = handBack(next, field, itemId, back);
  }
  return { dna: forget(dropFallback(next, itemId), itemId), restored };
}

const mapSources = (dna, fn) => ({ ...dna, sources: Object.fromEntries(Object.entries(dna.sources).map(([id, list]) => [id, list.map((s) => fn(s, id))])) });
/** `itemId` leaves a field: what was there before it comes back, now or (when another DNA covers it) once that one ends. */
function handBack(dna, field, itemId, back) {
  const active = { ...dna.active };
  if (active[field] === itemId) { if (back) active[field] = back; else delete active[field]; }
  return mapSources({ ...dna, active }, (s) => (s.field === field && s.fallback === itemId ? { ...s, fallback: back } : s));
}
/** Nothing waits for a DNA that is gone any more. */
const dropFallback = (dna, itemId) => mapSources(dna, (s) => (s.fallback === itemId ? { ...s, fallback: null } : s));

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
  const temp = source.kind === "item" || source.kind === "timed";
  if (next.active[field] === itemId) {
    // Already there because of another temporary source: this one holds the field too, with the same way back. For good:
    // the field is its own now, so the temporary ones no longer give it back when they end.
    const holder = list.find((s) => s.field === field);
    if (!holder) return { dna: next, activated: null };
    const mine = temp ? next.sources[itemId].map((s) => (s.id === source.id ? { ...s, field, fallback: holder.fallback ?? null } : s))
      : next.sources[itemId].map(({ field: f, fallback: b, ...s }) => (f && f !== field ? { ...s, field: f, fallback: b } : s));
    return { dna: { ...next, sources: { ...next.sources, [itemId]: mine } }, activated: null };
  }
  const prev = next.active[field] ?? null;
  const r = setActive(next, field, itemId, { rulesOf: () => dnaRules });
  if (!r.ok) return { dna: next, activated: null };
  // A temporary activation remembers what was there, to put it back when it ends.
  const sources = { ...r.dna.sources, [itemId]: r.dna.sources[itemId].map((s) => (s.id === source.id && temp ? { ...s, field, fallback: prev } : s)) };
  next = { ...r.dna, sources };
  return { dna: next, activated: field };
}

/**
 * Remove sources (by id) everywhere. A DNA left with no source at all, that only ever had temporary ones, is no
 * longer owned (→ removeIds). A field a temporary source activated goes back to what was there before it (when still
 * owned), unless another source holds the field too; a field covered by another DNA goes back once that one ends.
 * ownedIds: ids still on the actor. → { dna, removeIds: [itemId], restored: [{ field, itemId|null }] }
 */
export function endSources(dna, ids, ownedIds) {
  const owned = new Set(ownedIds);
  let next = dna;
  const removeIds = [];
  for (const sourceId of ids) {
    for (const itemId of Object.keys(next.sources)) {
      const s = next.sources[itemId].find((x) => x.id === sourceId);
      if (!s) continue;
      const left = next.sources[itemId].filter((x) => x.id !== sourceId);
      next = { ...next, sources: { ...next.sources, [itemId]: left } };
      if (s.field && !left.some((x) => x.field === s.field)) {
        next = handBack(next, s.field, itemId, s.fallback && owned.has(s.fallback) && s.fallback !== itemId ? s.fallback : null);
      }
      if (!left.length) { removeIds.push(itemId); owned.delete(itemId); next = forget(dropFallback(next, itemId), itemId); }
    }
  }
  const restored = Object.keys(dna.active).filter((f) => next.active[f] !== dna.active[f]).map((field) => ({ field, itemId: next.active[field] ?? null }));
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
 * Evolve: the DNA item that came from `fromUuid` becomes the one from `toUuid` — same fields, same sources, and a field
 * that was waiting to go back to the old one goes back to the new one.
 * originOf(itemId) → uuid · newId: the new DNA item's id · owned: the character already had the new one
 * → { dna, oldId } | null when the character lacks `from` (or it would become itself).
 */
export function evolveIn(dna, ownedIds, originOf, fromUuid, newId, { owned = false } = {}) {
  const oldId = ownedIds.find((id) => originOf(id) === fromUuid);
  if (!oldId || oldId === newId) return null;
  // A DNA is active in one field at a time: the evolved one takes the old one's field.
  const moved = Object.values(dna.active).includes(oldId);
  const active = Object.fromEntries(Object.entries(dna.active).filter(([, id]) => !(moved && id === newId)).map(([f, id]) => [f, id === oldId ? newId : id]));
  const mine = dna.sources[newId]?.length ? dna.sources[newId] : owned ? [{ id: `own${newId}`, kind: "permanent" }] : [];
  const old = dna.sources[oldId]?.length ? dna.sources[oldId] : [{ id: `evo${oldId}`, kind: "permanent" }];
  const sources = { ...dna.sources, [newId]: [...mine, ...old] };
  delete sources[oldId];
  const next = mapSources({ ...dna, active, sources }, (s, id) => (s.fallback === oldId ? { ...s, fallback: id === newId ? null : newId } : id === newId && s.fallback === newId ? { ...s, fallback: null } : s));
  return { dna: next, oldId };
}
