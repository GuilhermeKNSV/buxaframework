import { isPlainObject } from "../deep.mjs";

/**
 * DNA (ADR 0017, board 86; owner brief 2026-11-28). Pure.
 * A DNA is a Buxa item of kind "dna" (same rules as items and passive skills). On a character it is an embedded item
 * kept out of the inventory (like a learned skill). Header fields of type "dna" each hold one active DNA; a DNA's
 * bonuses, effects and skills count only while it is active in a field.
 *
 * Item rules: dna: { fields: [fieldId], level?: 1..999, locked?: bool } — the Equippable fields it fits; the level a
 *   player needs to make it active; locked: once active, only the GM (or an item, skill or effect) takes it out.
 * Actor flag (flags.buxaframework.dna): { schemaVersion, active: { [fieldId]: itemId }, sources: { [itemId]: [source] } }
 *   source = { id, kind: "permanent" | "gm" | "item" | "skill" | "effect", from?, until?, fallback? } (phase 2 fills
 *   the timed ones; an item with no sources entry counts as permanently owned).
 */
export const DNA_KIND = "dna";
export const DNA_VERSION = 1;
export const FIELD_TYPES = Object.freeze(["text", "dna"]);
/** Who may change an Equippable field from the sheet: the player, only the GM, or only items / skills / effects (and the GM). */
export const SWITCH_RIGHTS = Object.freeze(["player", "gm", "effect"]);
export const TAB_VISIBILITY = Object.freeze(["everyone", "gm"]);
const ID = /^[A-Za-z0-9_-]{1,40}$/;

export const isDnaKind = (kind) => kind === DNA_KIND;

/** Checks the DNA part of an item's rules. err(field, message). */
export function validateDnaRules(rules, err) {
  if (rules.dna === undefined || rules.dna === null) return;
  if (!isPlainObject(rules.dna)) return err("dna", "the fields it fits");
  const f = rules.dna.fields;
  if (!Array.isArray(f) || f.length > 24 || f.some((x) => typeof x !== "string" || !ID.test(x))) err("dna.fields", "pick the fields it fits");
  else if (new Set(f).size !== f.length) err("dna.fields", "a field is picked twice");
  const { level, locked } = rules.dna;
  if (level !== undefined && !(Number.isInteger(level) && level >= 0 && level <= 999)) err("dna.level", "a level, 0 to 999");
  if (locked !== undefined && typeof locked !== "boolean") err("dna.locked", "on or off");
}

/** The fields a DNA fits (its rules). */
export const fitsOf = (rules) => (Array.isArray(rules?.dna?.fields) ? rules.dna.fields : []);
export const fits = (rules, fieldId) => fitsOf(rules).includes(fieldId);

/** Header fields that hold DNA (progression config fields with type "dna"). */
export const dnaFieldsOf = (cfg) => (cfg?.fields ?? []).filter((f) => f.type === "dna");

/** The actor flag, read safely: unknown or broken data reads as empty (ADR 0001). */
export function readDna(flag) {
  const empty = { schemaVersion: DNA_VERSION, active: {}, sources: {} };
  if (!isPlainObject(flag) || flag.schemaVersion !== DNA_VERSION) return empty;
  const active = {};
  for (const [k, v] of Object.entries(isPlainObject(flag.active) ? flag.active : {})) if (ID.test(k) && typeof v === "string" && v) active[k] = v;
  const sources = {};
  for (const [k, v] of Object.entries(isPlainObject(flag.sources) ? flag.sources : {})) if (Array.isArray(v)) sources[k] = v.filter(isPlainObject);
  // Phase 3: this character's own rules (DNA settings window) — who may change a field, and the tab's visibility.
  const rights = {};
  for (const [k, v] of Object.entries(isPlainObject(flag.rights) ? flag.rights : {})) if (ID.test(k) && SWITCH_RIGHTS.includes(v)) rights[k] = v;
  const tab = TAB_VISIBILITY.includes(flag.tab) ? flag.tab : null;
  return { schemaVersion: DNA_VERSION, active, sources, rights, tab };
}

/** A field as this character sees it: the world field with this character's "who may change it" when set. */
export const fieldFor = (field, dna) => (dna?.rights?.[field.id] ? { ...field, switch: dna.rights[field.id] } : field);
/** The DNA tab visibility for this character: its own choice, else the world's. */
export const tabFor = (worldTab, dna) => dna?.tab ?? worldTab;

/** Item ids active in some field (only those still owned). */
export function activeIds(dna, ownedIds) {
  const owned = ownedIds instanceof Set ? ownedIds : new Set(ownedIds);
  return new Set(Object.values(dna.active).filter((id) => owned.has(id)));
}

/** Which field (if any) each owned DNA is active in. → Map(itemId → fieldId) */
export function activeFieldOf(dna) {
  return new Map(Object.entries(dna.active).map(([f, id]) => [id, f]));
}

/**
 * Put a DNA in a field (or empty it with null). A DNA is active in one field at a time: moving it to another field
 * empties the first. → { ok, dna } | { ok: false, reason }
 */
export function setActive(dna, field, itemId, { rulesOf = () => null } = {}) {
  if (itemId !== null && !fits(rulesOf(itemId), field)) return { ok: false, reason: "does-not-fit" };
  const active = { ...dna.active };
  for (const [f, id] of Object.entries(active)) if (id === itemId) delete active[f];
  if (itemId === null) delete active[field]; else active[field] = itemId;
  return { ok: true, dna: { ...dna, active } };
}

/**
 * Why a player can't make this change on the sheet (the GM, items and effects always can).
 * level: the character's level · → { reason: "stuck" | "asleep", level? } | null
 */
export function switchBlock(dna, field, itemId, { rulesOf, level }) {
  const now = dna.active[field];
  if (now === itemId) return null;
  if (now && rulesOf(now)?.dna?.locked === true) return { reason: "stuck" };
  if (itemId && rulesOf(itemId)?.dna?.locked === true && Object.values(dna.active).includes(itemId)) return { reason: "stuck" };
  const need = itemId ? rulesOf(itemId)?.dna?.level ?? 0 : 0;
  return need > 0 && !(level >= need) ? { reason: "asleep", level: need } : null;
}

/** The DNA is no longer owned: out of every field and its sources gone. */
export function forget(dna, itemId) {
  const active = Object.fromEntries(Object.entries(dna.active).filter(([, id]) => id !== itemId));
  const sources = { ...dna.sources };
  delete sources[itemId];
  return { ...dna, active, sources };
}

/** May this user change this field from the sheet? field: { switch } · isGM, isOwner */
export function canSwitch(field, { isGM, isOwner }) {
  if (isGM) return true;
  return isOwner === true && (field?.switch ?? "player") === "player";
}

/** Is the DNA tab shown to this user? (world setting, GM always sees it) */
export const tabVisible = (visibility, isGM) => isGM || visibility !== "gm";

/**
 * Should an owned item count for bonuses, effects and things? DNA only while active; everything else as before.
 * → { skip, equipped } (equipped: true for an active DNA, so "while equipped" parts apply too).
 */
export function dnaGate(kind, itemId, active) {
  if (!isDnaKind(kind)) return { skip: false, equipped: false };
  const on = active.has(itemId);
  return { skip: !on, equipped: on };
}
