/**
 * World item (template) vs. a character's copy, and discovery (items R62-R63, R69, R89-R90; design m2d/Discovery). Pure.
 *
 * A copy remembers the world item it came from (flag `origin`, a uuid). A copy "follows" the world item for every
 * rule it has not changed itself: when the world item is saved, each copy takes the new value of every rule that
 * still equals the world item's OLD value, and keeps its own value for the rest. Discovery states always stay
 * per copy (what one party found out is theirs), so they are ignored when comparing and carried over by entry id.
 */
import { deepEqual, deepClone, isPlainObject } from "../deep.mjs";
import { DISCOVERY } from "./rules.mjs";

export const ITEM_KINDS = Object.freeze(["item", "magic", "passive", "branch", "form", "effect", "dna"]);
const LISTS = ["dice", "increases", "effects"];
const IGNORED = new Set(["schemaVersion", "rev"]);

export const discoveryOf = (entry) => entry?.discovery ?? "revealed";

/** A rule value without discovery states (lists and description pieces). */
function stripped(key, value) {
  if (LISTS.includes(key) && Array.isArray(value)) return value.map(({ discovery: _d, ...rest }) => rest);
  if (key === "description" && isPlainObject(value)) return { ...value, pieces: (value.pieces ?? []).map(({ discovery: _d, ...rest }) => rest) };
  return value;
}

/** Take `value` (from the world item) but keep this copy's discovery states, matched by entry id. */
function withDiscoveryOf(key, value, copyValue) {
  const states = new Map();
  if (LISTS.includes(key) && Array.isArray(copyValue)) for (const e of copyValue) states.set(e.id, e.discovery);
  if (key === "description" && isPlainObject(copyValue)) for (const p of copyValue.pieces ?? []) states.set(p.id, p.discovery);
  const keep = (e) => (states.has(e.id) && states.get(e.id) !== undefined ? { ...e, discovery: states.get(e.id) } : e);
  if (LISTS.includes(key) && Array.isArray(value)) return value.map(keep);
  if (key === "description" && isPlainObject(value)) return { ...value, pieces: (value.pieces ?? []).map(keep) };
  return deepClone(value);
}

const keysOf = (a, b) => [...new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])].filter((k) => !IGNORED.has(k));

/** Rules this copy has made its own (they differ from the world item, discovery aside). */
export function ownRuleKeys(copy, template) {
  return keysOf(copy, template).filter((k) => !deepEqual(stripped(k, copy?.[k]), stripped(k, template?.[k])));
}

/** "Follow the world item again": every rule from the world item, this copy's discovery kept. */
export function followTemplate(copy, template) {
  const next = {};
  for (const k of keysOf(copy, template)) if (template?.[k] !== undefined) next[k] = withDiscoveryOf(k, template[k], copy?.[k]);
  return { ...next, schemaVersion: template.schemaVersion };
}

/**
 * The world item was saved: bring a copy along for every rule it had not changed (it still equals the old value).
 * @returns {{ rules: object, changed: boolean }}
 */
export function pushTemplate(copy, oldTemplate, newTemplate) {
  const next = deepClone(copy);
  let changed = false;
  for (const k of keysOf(oldTemplate, newTemplate)) {
    const follows = deepEqual(stripped(k, copy?.[k]), stripped(k, oldTemplate?.[k]));
    if (!follows || deepEqual(stripped(k, oldTemplate?.[k]), stripped(k, newTemplate?.[k]))) continue;
    if (newTemplate[k] === undefined) delete next[k];
    else next[k] = withDiscoveryOf(k, newTemplate[k], copy?.[k]);
    changed = true;
  }
  return { rules: next, changed };
}

/**
 * Everything players can discover, in sheet order: dice, bonuses, ★ effects, description pieces.
 * Labels are built by the caller (`label(kind, entry, index)`).
 */
export function discoveryEntries(rules, label) {
  const out = [];
  (rules.dice ?? []).forEach((d, i) => out.push({ kind: "dice", path: `dice.${i}.discovery`, id: d.id, state: discoveryOf(d), label: label("dice", d, i) }));
  (rules.increases ?? []).forEach((d, i) => out.push({ kind: "bonus", path: `increases.${i}.discovery`, id: d.id, state: discoveryOf(d), label: label("bonus", d, i) }));
  (rules.effects ?? []).forEach((d, i) => out.push({ kind: "effect", path: `effects.${i}.discovery`, id: d.id, state: discoveryOf(d), label: label("effect", d, i) }));
  if (rules.description?.mode === "modular") {
    (rules.description.pieces ?? []).forEach((p, i) => out.push({ kind: "text", path: `description.pieces.${i}.discovery`, id: p.id, state: discoveryOf(p), label: label("text", p, i) }));
  }
  return out;
}

/** Set every discoverable entry to one state ("Reveal all" / "Lock all"). */
export function setAllDiscovery(rules, state) {
  if (!DISCOVERY.includes(state)) return rules;
  const next = deepClone(rules);
  for (const k of LISTS) next[k] = (next[k] ?? []).map((e) => ({ ...e, discovery: state }));
  if (next.description?.pieces) next.description.pieces = next.description.pieces.map((p) => ({ ...p, discovery: state }));
  return next;
}

/** Dice that may be rolled (items R90): only Revealed entries, from any path. */
export const rollableDice = (rules) => (rules.dice ?? []).filter((d) => discoveryOf(d) === "revealed");
