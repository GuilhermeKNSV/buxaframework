/**
 * Document and batch editor (M11b; directories R12–R14, R38, R39; board 40). Pure.
 * A field reads a value from a document's source data and turns a new value into a change. In batch mode only the
 * ticked fields are written; in single mode only the fields the user touched (both arrive here as `checked`).
 * Item rules (rarity, stacking, equip) are changed on a copy of the item's Buxa rules and validated by the caller.
 */
import { ALL_RARITIES, cleanRarity } from "../rarity.mjs";
import { isPlainObject, deepClone } from "../deep.mjs";
import { NPC_KINDS } from "../npc/npc.mjs";

const getPath = (o, path) => path.split(".").reduce((x, k) => (x === null || x === undefined ? undefined : x[k]), o);
// An empty box is "no value", never 0 (clearing a ticked range must not write 0 everywhere).
const num = (min, max) => (v) => { if (v === "" || v === null || v === undefined) return undefined; const n = Number(v); return Number.isFinite(n) && n >= min && n <= max ? n : undefined; };
const bool = (v) => (v === true || v === "true" || v === "on" ? true : v === false || v === "false" || v === "" || v === null ? false : undefined);
const text = (max) => (v) => { const s = String(v ?? "").trim(); return s && s.length <= max ? s : undefined; };
const choice = (list) => (v) => { const x = list.find((c) => String(c) === String(v)); return x === undefined ? undefined : x; };
const color = (v) => (v === "" || v === null ? null : /^#[0-9a-f]{6}$/i.test(String(v)) ? String(v).toLowerCase() : undefined);

/** Paths that are never accepted: traversal, URLs, control characters (directories R18). */
export function safeImagePath(v) {
  const s = String(v ?? "").trim();
  if (!s || s.length > 500) return undefined;
  let d = s;
  for (let i = 0; i < 3; i++) { try { const n = decodeURIComponent(d); if (n === d) break; d = n; } catch { return undefined; } }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(d) || /(^|[\\/])\.\.([\\/]|$)/.test(d) || /^[a-z][a-z0-9+.-]*:/i.test(d) || d.startsWith("//")) return undefined;
  return s;
}

export const DISPOSITIONS = Object.freeze([-2, -1, 0, 1]);
export const DISPLAY_MODES = Object.freeze([0, 10, 20, 30, 40, 50]);

/** Fields per document type, grouped in sections. kind: "text" | "image" | "number" | "bool" | "choice" | "color". */
export const FIELDS = Object.freeze({
  Actor: [
    { id: "name", section: "actor", kind: "text", path: "name", parse: text(120), single: true },
    { id: "img", section: "actor", kind: "image", path: "img", parse: safeImagePath },
    { id: "tokenImg", section: "token", kind: "image", path: "prototypeToken.texture.src", parse: safeImagePath },
    { id: "size", section: "token", kind: "number", path: "prototypeToken.width", also: ["prototypeToken.height"], parse: num(0.25, 20), step: 0.25 },
    { id: "scale", section: "token", kind: "number", path: "prototypeToken.texture.scaleX", also: ["prototypeToken.texture.scaleY"], parse: num(0.2, 3), step: 0.05 },
    { id: "disposition", section: "token", kind: "choice", path: "prototypeToken.disposition", choices: DISPOSITIONS, parse: choice(DISPOSITIONS) },
    { id: "displayName", section: "token", kind: "choice", path: "prototypeToken.displayName", choices: DISPLAY_MODES, parse: choice(DISPLAY_MODES) },
    { id: "displayBars", section: "token", kind: "choice", path: "prototypeToken.displayBars", choices: DISPLAY_MODES, parse: choice(DISPLAY_MODES) },
    { id: "lockRotation", section: "token", kind: "bool", path: "prototypeToken.lockRotation", parse: bool },
    { id: "sight", section: "vision", kind: "bool", path: "prototypeToken.sight.enabled", parse: bool },
    { id: "sightRange", section: "vision", kind: "number", path: "prototypeToken.sight.range", parse: num(0, 10000), step: 1 },
    { id: "lightDim", section: "light", kind: "number", path: "prototypeToken.light.dim", parse: num(0, 10000), step: 1 },
    { id: "lightBright", section: "light", kind: "number", path: "prototypeToken.light.bright", parse: num(0, 10000), step: 1 },
    { id: "lightColor", section: "light", kind: "color", path: "prototypeToken.light.color", parse: color },
    // Board 92: when every selected actor is a character or an NPC (or only NPCs), their own settings too.
    { id: "hpMax", section: "actor", kind: "number", path: "system.attributes.hp.max", parse: num(0, 999999), step: 1, only: ["character", "npc"] },
    { id: "walk", section: "actor", kind: "number", path: "system.attributes.movement.walk", parse: num(0, 10000), step: 5, only: ["character", "npc"] },
    { id: "cr", section: "actor", kind: "number", path: "system.details.cr", parse: num(0, 30), step: 0.125, only: ["npc"] },
    { id: "npcKind", section: "actor", kind: "choice", path: "flags.buxaframework.npc.kind", extra: { "flags.buxaframework.npc.schemaVersion": 1 }, choices: NPC_KINDS, parse: choice(NPC_KINDS), only: ["npc"] }
  ],
  Item: [
    { id: "name", section: "item", kind: "text", path: "name", parse: text(120), single: true },
    { id: "img", section: "item", kind: "image", path: "img", parse: safeImagePath },
    { id: "rarity", section: "item", kind: "choice", rule: "rarity", choices: ALL_RARITIES, parse: (v) => cleanRarity(v, undefined) },
    { id: "stackable", section: "item", kind: "bool", rule: "stackable", parse: bool },
    { id: "stackMax", section: "item", kind: "number", rule: "stackMax", parse: num(1, 999999), step: 1 },
    { id: "canEquip", section: "item", kind: "bool", rule: "canEquip", parse: bool },
    // Board 92: more for items; physical ones (Buxa kind "item") also weight, price and how many.
    { id: "typeLabel", section: "item", kind: "text", rule: "typeLabel", parse: (v) => { const s = String(v ?? "").trim(); return s.length <= 48 ? s : undefined; } },
    { id: "weight", section: "item", kind: "number", path: "system.weight.value", parse: num(0, 999999), step: 0.1, only: ["item"] },
    { id: "price", section: "item", kind: "number", path: "system.price.value", parse: num(0, 99999999), step: 1, only: ["item"] },
    { id: "quantity", section: "item", kind: "number", path: "system.quantity", parse: num(1, 999999), step: 1, only: ["item"] }
  ]
});
export const SECTIONS = Object.freeze({ Actor: ["actor", "token", "vision", "light"], Item: ["item"] });

/** What kind of thing a document is, for kind-only fields: an actor's type, an item's Buxa kind. */
export const subtypeOf = (type, source, rules) => (type === "Actor" ? source?.type ?? "" : rules?.kind ?? "item");

/** The fields for these documents: kind-only fields only when every one of them is that kind (board 92). */
export function fieldsFor(type, docs) {
  return (FIELDS[type] ?? []).filter((f) => !f.only || (docs.length > 0 && docs.every((d) => f.only.includes(subtypeOf(type, d.source, d.rules)))));
}

/** A field's current value on one document (source data + its Buxa item rules). */
export function readField(field, source, rules) {
  if (field.path) return getPath(source, field.path) ?? null;
  const r = rules ?? {};
  if (field.rule === "rarity") return r.rarity ?? "common";
  if (field.rule === "stackable") return Boolean(r.stack);
  if (field.rule === "stackMax") return r.stack?.max ?? null;
  if (field.rule === "canEquip") return r.equip?.enabled === true;
  if (field.rule === "typeLabel") return r.typeLabel ?? "";
  return null;
}

/** The value all documents share, or MIXED when they differ (the editor shows "— different —"). */
export const MIXED = Symbol("mixed");
export function sharedValue(field, docs) {
  if (!docs.length) return null;
  const first = readField(field, docs[0].source, docs[0].rules);
  return docs.every((d) => readField(field, d.source, d.rules) === first) ? first : MIXED;
}

/** Parse what the user typed for the checked fields. → { values, errors: { [fieldId]: true } } */
export function parseValues(type, raw, checked, { batch }) {
  const values = {};
  const errors = {};
  for (const f of FIELDS[type] ?? []) {
    if (!checked.has(f.id) || (batch && f.single)) continue;
    const v = f.parse(raw[f.id]);
    if (v === undefined) errors[f.id] = true;
    else values[f.id] = v;
  }
  return { values, errors };
}

/**
 * The change for one document. newKey(): a fresh stack key for an item that becomes stackable.
 * → { update: { path: value } | null, rules: new rules | null }
 */
export function patchFor(type, values, source, rules, { newKey = () => "stk000000000000" } = {}) {
  const update = {};
  let next = null;
  for (const f of FIELDS[type] ?? []) {
    if (!(f.id in values)) continue;
    const v = values[f.id];
    if (f.path) {
      for (const p of [f.path, ...(f.also ?? [])]) if (getPath(source, p) !== v) update[p] = v;
      // A field that writes into a versioned flag also writes its version (an NPC's kind).
      if (update[f.path] !== undefined) for (const [p, x] of Object.entries(f.extra ?? {})) if (getPath(source, p) !== x) update[p] = x;
      continue;
    }
    next ??= deepClone(isPlainObject(rules) ? rules : {});
    if (f.rule === "rarity") next.rarity = v;
    if (f.rule === "stackable") next.stack = v ? { key: next.stack?.key ?? newKey(), max: next.stack?.max ?? 99 } : null;
    if (f.rule === "canEquip") next.equip = { any: true, types: [], ...(isPlainObject(next.equip) ? next.equip : {}), enabled: v };
    if (f.rule === "typeLabel") next.typeLabel = v;
  }
  if (next && "stackMax" in values && next.stack) next.stack = { ...next.stack, max: values.stackMax };
  const changedRules = next && JSON.stringify(next) !== JSON.stringify(rules ?? {}) ? next : null;
  return { update: Object.keys(update).length ? update : null, rules: changedRules };
}
