/**
 * Edit many items at once in the real Configure window (board 108 A, owner 2026-12-05). Pure.
 *
 * The window edits one draft: the first picked item's rules, with categories widened to every category any picked
 * item has. What gets written is only what the user changed: the difference between that starting draft and the
 * current one, leaf by leaf (lists such as dice count as one value: changing them replaces them on every item).
 * Categories are added to or removed from each item's own list instead. Everything untouched stays as each item
 * has it.
 */
import { deepClone, deepEqual, isPlainObject } from "../deep.mjs";
import { getPath, setPath, unsetPath } from "../forms.mjs";
import { readVersioned } from "../versioned.mjs";
import { ITEM_RULES_VERSION, defaultItemRules, validateItemRules } from "./rules.mjs";
import { descriptionOf } from "./writing.mjs";
import { upgradeGroups } from "./groups.mjs";
import { newItemRules } from "./new-rules.mjs";

const SKIP = new Set(["rev", "schemaVersion", "categories"]);

/**
 * An item's rules as the Configure window edits them (also used for one item). raw: the stored flag.
 * defaults: { rarity, descriptionMode } for an item with no valid rules yet.
 */
export function editableRules(raw, defaults = {}) {
  const read = readVersioned(raw, [ITEM_RULES_VERSION]);
  // Old dice become dice groups here, so the Dice page shows them and saving keeps them (owner 2026-12-13).
  const draft = read.ok && validateItemRules(read.value).length === 0 ? deepClone(upgradeGroups(read.value)) : { ...defaultItemRules(), rarity: defaults.rarity ?? "common" };
  delete draft.rev;
  // The description is edited as one object (items R65): older items start from their flavor text.
  if (!draft.description) draft.description = read.ok ? descriptionOf(draft) : { mode: defaults.descriptionMode ?? "standard", text: "", pieces: [] };
  if (draft.display && "flavor" in draft.display) {
    if (draft.display.flavor === false) draft.description = { ...draft.description, mode: "off" };
    const { flavor: _f, ...display } = draft.display;
    draft.display = display;
  }
  return draft;
}

const tagsOf = (r) => (Array.isArray(r?.categories) ? r.categories : []);

/** The starting draft for many items: the first one's rules, with every category any of them has. */
export function manyBase(list) {
  const base = deepClone(list[0]);
  const union = [...new Set(list.flatMap(tagsOf))];
  if (union.length) base.categories = union; else delete base.categories;
  return base;
}

/** How many of the items have each category: Map(id → n). */
export const categoryCounts = (list) => list.flatMap(tagsOf).reduce((m, id) => m.set(id, (m.get(id) ?? 0) + 1), new Map());

function leaves(a, b, path, out) {
  if (isPlainObject(a) && isPlainObject(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!path && SKIP.has(k)) continue;
      leaves(a[k], b[k], path ? `${path}.${k}` : k, out);
    }
    return out;
  }
  if (!deepEqual(a, b)) out.push(path);
  return out;
}

/** Paths whose value is not the same on every item (lists compare whole). */
export function mixedPaths(list) {
  const out = new Set();
  for (const r of list.slice(1)) for (const p of leaves(list[0], r, "", [])) out.add(p);
  return out;
}

/** True when the control at `path` shows a value that differs between the items. */
export const isMixed = (mixed, path) => [...mixed].some((m) => m === path || m.startsWith(`${path}.`) || path.startsWith(`${m}.`));

/**
 * What the user changed: { set: [{ path, value }], unset: [path], add: [catId], remove: [catId] }.
 */
export function manyChanges(base, draft) {
  const set = [], unset = [];
  for (const path of leaves(base, draft, "", [])) {
    const v = getPath(draft, path);
    if (v === undefined) unset.push(path); else set.push({ path, value: deepClone(v) });
  }
  const before = tagsOf(base), after = tagsOf(draft);
  return { set, unset, add: after.filter((id) => !before.includes(id)), remove: before.filter((id) => !after.includes(id)) };
}

export const changeCount = (c) => c.set.length + c.unset.length + c.add.length + c.remove.length;

/**
 * One item's rules with the changes on top. newKey(): a fresh stack key. The stack key is an item's identity (only
 * items with the same key stack together), so it is never copied from one item to the others: an item keeps its own
 * key, and one that becomes stackable here gets a new one (owner 2026-12-05: 30 items made stackable at once all got
 * the first item's key and every different item merged into one stack).
 */
export function applyMany(rules, c, { newKey = null } = {}) {
  let out = deepClone(rules);
  for (const { path, value } of c.set) out = setPath(out, path, deepClone(value));
  for (const path of c.unset) out = unsetPath(out, path);
  if (c.add.length || c.remove.length) {
    const tags = [...new Set([...tagsOf(out).filter((id) => !c.remove.includes(id)), ...c.add])];
    if (tags.length) out.categories = tags; else delete out.categories;
  }
  if (out.stack && c.set.some((s) => s.path === "stack" || s.path.startsWith("stack."))) {
    const own = rules?.stack?.key ?? newKey?.();
    if (own) out.stack = { ...out.stack, key: own };
  }
  return out;
}

/** Undo one change in the draft (a ✕ in the footer): the path goes back to how it started. */
export function revertChange(base, draft, path) {
  if (path.startsWith("cat:")) {
    const id = path.slice(4);
    const had = tagsOf(base).includes(id);
    const tags = tagsOf(draft).filter((x) => x !== id);
    const next = had ? [...tags, id] : tags;
    const { categories: _c, ...rest } = draft;
    return next.length ? { ...rest, categories: next } : rest;
  }
  const v = getPath(base, path);
  return v === undefined ? unsetPath(draft, path) : setPath(draft, path, deepClone(v));
}

/**
 * Clear item (owner 2026-12-05): the rules a brand-new item of the same kind starts with. mode "keep" keeps the rarity
 * (the window keeps the name and picture); "all" starts from the world's new-item rarity. A skill stays a skill.
 */
export function clearedRules(rules, mode, defaults = {}) {
  if (rules?.kind === "effect") return deepClone(rules); // effects have their own editor
  const kind = rules?.kind && rules.kind !== "item" ? rules.kind : "";
  return editableRules(newItemRules({ rarity: mode === "keep" ? rules?.rarity : defaults.rarity ?? "common", skill: kind }), defaults);
}
