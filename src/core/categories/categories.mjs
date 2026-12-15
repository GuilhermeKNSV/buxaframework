import { isPlainObject } from "../deep.mjs";
import { sumIncreases } from "../items/increases.mjs";

/**
 * Categories (board 95 A, owner 2026-11-29). Pure.
 * The GM's own tags (Sword, Fire, Magic…). One world list (setting "categories"); items, skills, DNA, forms and
 * effects carry the ids they belong to (rules.categories). Anything that gives bonuses can point at a whole category:
 * an increase whose target is
 *   { kind: "category", key: catId, field: "damage" | "healing" | "roll" | "cost" }  (things in that category)
 *   { kind: "against", key: catId, field: "damage" }  (hits on a target that is in that category: its DNA or form)
 *   { kind: "against", key: catId, field: "advantage" | "disadvantage" }  (combat dice: the attack test's roll mode
 *     against a target in that category; no amount, owner 2026-12-05)
 * Bonuses are summed like other increases: effective = (1 + percent/100) × (base + flat).
 * setting: { schemaVersion, list: [{ id, name, color, for? }] }
 * Owner 2026-12-12: a category is for items (items, skills, effects, DNA, forms) or for characters (actors); one
 * without "for" (made before) shows in both places.
 */
export const CAT_FOR = Object.freeze(["items", "actors"]);
/** Does this category show where things of this sort are picked ("items" | "actors")? */
export const catFits = (c, what) => !c?.for || c.for === what;
export const CATEGORIES_VERSION = 1;
export const CAT_FIELDS = Object.freeze(["damage", "healing", "roll", "cost"]);
export const CAT_LIMITS = Object.freeze({ list: 200, name: 40, perItem: 12 });
export const CAT_COLORS = Object.freeze(["#e07a7a", "#e0a35a", "#f2ca43", "#5fd08a", "#7cc8ff", "#5aa0ff", "#c8a0ff", "#ff9ec8", "#9098a6"]);
const ID = /^[a-z0-9-]{1,40}$/;
const isHex = (c) => typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c);

/** The world list, read safely (unknown version, broken or duplicate rows dropped). */
export function readCategories(raw) {
  const out = { schemaVersion: CATEGORIES_VERSION, list: [] };
  if (!isPlainObject(raw) || raw.schemaVersion !== CATEGORIES_VERSION || !Array.isArray(raw.list)) return out;
  const seen = new Set();
  for (const c of raw.list) {
    if (out.list.length >= CAT_LIMITS.list) break;
    if (!isPlainObject(c) || !ID.test(c.id ?? "") || seen.has(c.id)) continue;
    const name = typeof c.name === "string" ? c.name.trim().slice(0, CAT_LIMITS.name) : "";
    if (!name) continue;
    seen.add(c.id);
    out.list.push({ id: c.id, name, color: isHex(c.color) ? c.color : CAT_COLORS.at(-1), ...(CAT_FOR.includes(c.for) ? { for: c.for } : {}) });
  }
  return out;
}

const slug = (name) => name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "cat";

/** A new category (or the one that already has this name). → { setting, id } | { error } */
export function addCategory(setting, name, color = null, forWhat = null) {
  const s = readCategories(setting);
  const clean = String(name ?? "").trim().slice(0, CAT_LIMITS.name);
  if (!clean) return { error: "name" };
  const same = s.list.find((c) => c.name.toLowerCase() === clean.toLowerCase());
  if (same) return { setting: s, id: same.id };
  if (s.list.length >= CAT_LIMITS.list) return { error: "full" };
  const base = slug(clean);
  let id = base;
  for (let n = 2; s.list.some((c) => c.id === id); n += 1) id = `${base}-${n}`;
  const c = isHex(color) ? color : CAT_COLORS[s.list.length % (CAT_COLORS.length - 1)];
  return { setting: { ...s, list: [...s.list, { id, name: clean, color: c, ...(CAT_FOR.includes(forWhat) ? { for: forWhat } : {}) }] }, id };
}

/** Rename / recolour one (blank name keeps the old one); forWhat "items" | "actors" | "both". */
export function editCategory(setting, id, { name, color, forWhat } = {}) {
  const s = readCategories(setting);
  return { ...s, list: s.list.map((c) => {
    if (c.id !== id) return c;
    const next = { ...c, name: typeof name === "string" && name.trim() ? name.trim().slice(0, CAT_LIMITS.name) : c.name, color: isHex(color) ? color : c.color };
    if (forWhat === "both") delete next.for; else if (CAT_FOR.includes(forWhat)) next.for = forWhat;
    return next;
  }) };
}

/** Removes one from the list. Items keep the id; an unknown id is simply ignored everywhere. */
export function removeCategory(setting, id) {
  const s = readCategories(setting);
  return { ...s, list: s.list.filter((c) => c.id !== id) };
}

/** The ids an item belongs to. */
export const tagsOf = (rules) => (Array.isArray(rules?.categories) ? rules.categories.filter((x) => typeof x === "string") : []);

/** Checks rules.categories. err(field, message). */
export function validateCategoryTags(rules, err) {
  const t = rules.categories;
  if (t === undefined || t === null) return;
  if (!Array.isArray(t) || t.length > CAT_LIMITS.perItem) return err("categories", `up to ${CAT_LIMITS.perItem} categories`);
  if (t.some((x) => typeof x !== "string" || !ID.test(x))) err("categories", "pick categories from the list");
  else if (new Set(t).size !== t.length) err("categories", "a category is picked twice");
}

/** Adds or removes one tag. */
export function toggleTag(rules, id) {
  const t = tagsOf(rules);
  const next = t.includes(id) ? t.filter((x) => x !== id) : [...t, id].slice(0, CAT_LIMITS.perItem);
  const { categories: _gone, ...rest } = rules;
  return next.length ? { ...rest, categories: next } : rest;
}

export const ROLL_MODE_FIELDS = Object.freeze(["advantage", "disadvantage"]);
/** A give that sets a roll mode against a category (it has no amount). */
export const isRollModeTarget = (t) => t?.kind === "against" && ROLL_MODE_FIELDS.includes(t.field);
export const isCategoryTarget = (t) => (t?.kind === "category" && CAT_FIELDS.includes(t.field)) || (t?.kind === "against" && t.field === "damage") || isRollModeTarget(t);

/**
 * Roll modes the actor's gives set against the target's categories (combat dice step 9). incs: the actor's category
 * increases (each may carry `from`, the name of what gives it) · against: the categories every target shares ·
 * catName(id) → name. → [{ mode, why }] for combineRollMode ("Ring of Webs · vs Spiders").
 */
export function rollModeSources(incs, against, catName = (id) => id) {
  const hit = new Set(against ?? []);
  return (incs ?? []).filter((inc) => isRollModeTarget(inc.target) && hit.has(inc.target.key))
    .map((inc) => ({ mode: inc.target.field, why: [inc.from, `vs ${catName(inc.target.key)}`].filter(Boolean).join(" · ") }));
}

/**
 * The bonus on one part of an item from category increases. incs: the actor's increases (any targets). tags: the
 * item's categories. field: damage | healing | roll | cost. against: the target's categories (damage only).
 * → { flat, percent }
 */
export function categoryMods(incs, { tags, field, against = null }) {
  const own = new Set(tags);
  const hit = against ? new Set(against) : null;
  const list = incs.filter((inc) => (inc.target?.kind === "category" && inc.target.field === field && own.has(inc.target.key))
    || (hit && field === "damage" && inc.target?.kind === "against" && hit.has(inc.target.key)));
  return sumIncreases(list);
}

/** "1d8+2" with a category bonus: floor((1d8+2 + flat) × multiplier). Unchanged when there is none. */
export function boostFormula(formula, { flat = 0, percent = 0 } = {}) {
  if (!flat && !percent) return formula;
  const withFlat = flat ? `${formula} ${flat > 0 ? "+" : "-"} ${Math.abs(flat)}` : formula;
  if (!percent) return withFlat;
  const m = Math.max(0, 1 + percent / 100);
  return `floor((${withFlat}) * ${Math.round(m * 1000) / 1000})`;
}

/** Costs after a category "cost" bonus (−2 = two cheaper). Never below 0; a cost of 0 is dropped. */
export function boostCosts(costs, mods) {
  if (!mods.flat && !mods.percent) return costs;
  const m = Math.max(0, 1 + mods.percent / 100);
  return costs.map((c) => ({ ...c, amount: Math.max(0, Math.round((c.amount + mods.flat) * m)) })).filter((c) => c.amount > 0);
}

/** The bonus fields a roll gets: its purpose's own (damage, healing) and "roll" for every roll. */
export const fieldsForPurpose = (purpose) => [...(purpose === "healing" ? ["healing"] : purpose === "check" || purpose === "other" ? [] : ["damage"]), "roll"];

/** Category ids in a category list view: [{ id, name, color, on }] (picked ones first, in pick order). */
export function tagView(setting, rules) {
  const s = readCategories(setting);
  const t = tagsOf(rules);
  const byId = new Map(s.list.map((c) => [c.id, c]));
  // Owner 2026-12-12: an item lists the item categories (and any it already has).
  return { picked: t.map((id) => byId.get(id)).filter(Boolean), all: s.list.filter((c) => catFits(c, "items") || t.includes(c.id)).map((c) => ({ ...c, on: t.includes(c.id) })) };
}

// ── Actor categories (board 109, owner 2026-12-05: "more damage against Spider") ─────────────────
/**
 * Actor flag `categories` = { schemaVersion, list: [catId] }: what the actor counts as for "against" bonuses (with its
 * DNA, forms and summon setup).
 */
export function readActorCategories(flag) {
  if (!isPlainObject(flag) || flag.schemaVersion !== CATEGORIES_VERSION || !Array.isArray(flag.list)) return [];
  return [...new Set(flag.list.filter((x) => typeof x === "string" && ID.test(x)))].slice(0, CAT_LIMITS.perItem);
}
/** The flag with one category put on (on: true), taken off (false) or flipped (undefined). */
export function withActorCategory(flag, id, on) {
  const cur = readActorCategories(flag);
  const has = cur.includes(id);
  const want = on === undefined ? !has : on;
  const list = want ? (has ? cur : [...cur, id].slice(0, CAT_LIMITS.perItem)) : cur.filter((x) => x !== id);
  return { schemaVersion: CATEGORIES_VERSION, list };
}

/**
 * How many items and actors use each category, for the lists ("12 items · 4 actors"). items: [rules], actors: [flag].
 * → Map(id → { items, actors })
 */
export function categoryUse(itemRules, actorFlags) {
  const m = new Map();
  const bump = (id, k) => { const e = m.get(id) ?? { items: 0, actors: 0 }; e[k] += 1; m.set(id, e); };
  for (const r of itemRules) for (const id of new Set(tagsOf(r))) bump(id, "items");
  for (const f of actorFlags) for (const id of readActorCategories(f)) bump(id, "actors");
  return m;
}
