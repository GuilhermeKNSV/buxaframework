/**
 * Everything an item, a skill or a skill tree node can give (board 65 A, owner 2026-11-21). Pure.
 * One catalog, built from the world's progression config, so the item configuration, the tree editor and the
 * Icons page (board 65 C) list the same things with the same names, colours and icons.
 *
 * A target is what Buxa sums (services/progression bonusIndex): { kind, key, field }
 *   attribute:<id>:value | attribute:<id>:mod · proficiency:<id>:value · resource:<id>:value (its max)
 *   stat:<STAT_KEYS>:value
 * A value is the same target written "kind:key:field", the form selects and picker tiles carry.
 * Icons: attributes, proficiencies and resources use the picture set on them in the progression settings; the stats
 * use the "giveIcons" world setting; with none, a Foundry core symbol (never an empty box).
 */
import { readCategories, CAT_FIELDS } from "../categories/categories.mjs";

// Owner 2026-12-05: armor class is gone (core/gives/retired.mjs turns old AC into damage reduction).
export const STAT_KEYS = Object.freeze(["speed", "initiative", "damageReduction", "damageDealt", "damageTaken", "effectResist"]);
/**
 * Stats where only a flat amount makes sense (a percent of AC or speed has no clear base). Damage dealt and taken are
 * already percents: their amount is "+5" = 5% more (negative = less); they change hits applied through dnd5e.
 */
export const FLAT_ONLY = new Set(["stat:ac", "stat:speed", "stat:initiative", "stat:damageDealt", "stat:damageTaken", "stat:effectResist"]);
/** Stats whose amount reads as a percent. */
export const PERCENT_STAT = new Set(["stat:damageDealt", "stat:damageTaken", "stat:effectResist"]);

const SVG = (n) => `icons/svg/${n}.svg`;
const ABILITY_ICON = { str: "sword", dex: "wingfoot", con: "regen", int: "book", wis: "eye", cha: "sound" };
export const ABILITY_COLOR = { str: "#e07a7a", dex: "#5fd08a", con: "#e0a35a", int: "#7cc8ff", wis: "#c8a0ff", cha: "#ff9ec8" };
export const BUILTIN_STAT = Object.freeze({
  ac: { icon: SVG("shield"), color: "#9098a6" },
  speed: { icon: SVG("walk"), color: "#5fd08a" },
  initiative: { icon: SVG("lightning"), color: "#f2ca43" },
  damageReduction: { icon: SVG("mage-shield"), color: "#9098a6" },
  damageDealt: { icon: SVG("sword"), color: "#e07a7a" },
  damageTaken: { icon: SVG("blood"), color: "#c04848" },
  effectResist: { icon: SVG("aura"), color: "#8fc0a0" }
});
const CAT_ICON = { damage: "sword", healing: "heal", roll: "d20", cost: "coins" };
const PROF_COLOR = "#d9b25a";
const isHex = (c) => typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c);
const pathOf = (icon) => (typeof icon?.path === "string" && icon.path.trim() ? icon.path.trim() : "");

export const valueOf = (t) => (t ? `${t.kind}:${t.key}:${t.field || "value"}` : "");
export function targetOf(value) {
  const [kind, key, field = "value"] = String(value ?? "").split(":");
  if (!kind || !key) return null;
  if (kind === "attribute") return { kind, key, field: field === "mod" ? "mod" : "value" };
  if (["proficiency", "resource", "stat"].includes(kind)) return { kind, key, field: "value" };
  // Board 95 A: a whole category (things in it, or hits against it).
  if (kind === "category" && CAT_FIELDS.includes(field)) return { kind, key, field };
  if (kind === "against" && ["damage", "advantage", "disadvantage"].includes(field)) return { kind, key, field };
  return null;
}
/** The icon slot a target uses (score and modifier share one; a category's parts too). */
export const iconKey = (t) => (t ? `${t.kind}:${t.key}` : "");

/**
 * cats: the categories setting (board 95 A) · cfg: normalized progression config · stats: the "giveIcons" setting ({ stats: { [key]: path } }) · L(key) → text
 * → { groups: [{ id, label, entries }], find(target) → entry | null }
 * entry = { value, target, key, label, sub, color, icon, own (a picture the GM set), builtin, flatOnly }
 */
export function giveCatalog(cfg, stats, L, cats = null) {
  const groups = [];
  const all = [];
  const push = (group, e) => { group.entries.push(e); all.push(e); };
  const entry = (target, label, sub, color, own, builtin) => ({
    value: valueOf(target), target, key: iconKey(target), label, sub, color, icon: own || builtin, own: Boolean(own), builtin, flatOnly: FLAT_ONLY.has(iconKey(target))
  });

  const attrs = { id: "attributes", label: L("BUXA.Gives.Group.attributes"), entries: [] };
  for (const a of cfg?.attributes ?? []) {
    const color = isHex(a.accent) ? a.accent : ABILITY_COLOR[a.ability] ?? "#e6e9f0";
    const builtin = SVG(ABILITY_ICON[a.ability] ?? "upgrade");
    push(attrs, entry({ kind: "attribute", key: a.id, field: "value" }, a.label, L("BUXA.Gives.Sub.score"), color, pathOf(a.icon), builtin));
    push(attrs, entry({ kind: "attribute", key: a.id, field: "mod" }, a.label, L("BUXA.Gives.Sub.mod"), color, pathOf(a.icon), builtin));
  }
  const profs = { id: "proficiencies", label: L("BUXA.Gives.Group.proficiencies"), entries: [] };
  if (cfg?.proficiencies?.enabled !== false) {
    for (const p of cfg?.proficiencies?.entries ?? []) {
      if (p.enabled === false) continue;
      push(profs, entry({ kind: "proficiency", key: p.id, field: "value" }, p.label, L("BUXA.Gives.Sub.prof"), isHex(p.accent) ? p.accent : PROF_COLOR, pathOf(p.icon), SVG("target")));
    }
  }
  const res = { id: "resources", label: L("BUXA.Gives.Group.resources"), entries: [] };
  for (const r of cfg?.resources ?? []) {
    push(res, entry({ kind: "resource", key: r.id, field: "value" }, r.label, L("BUXA.Gives.Sub.max"), isHex(r.color) ? r.color : "#8c65c6", pathOf(r.icon), SVG(r.link === "hp" ? "heal" : "aura")));
  }
  const combat = { id: "combat", label: L("BUXA.Gives.Group.combat"), entries: [] };
  for (const k of STAT_KEYS) {
    const b = BUILTIN_STAT[k];
    const own = typeof stats?.stats?.[k] === "string" ? stats.stats[k].trim() : "";
    push(combat, entry({ kind: "stat", key: k, field: "value" }, L(`BUXA.Gives.Stat.${k}`), L(`BUXA.Gives.StatSub.${k}`), isHex(stats?.colors?.[k]) ? stats.colors[k] : b.color, own, b.icon));
  }
  // Board 95 A: each category's parts (damage, healing, roll, cost of the things in it) and damage against it.
  const catGroup = { id: "categories", label: L("BUXA.Gives.Group.categories"), entries: [] };
  for (const c of readCategories(cats).list) {
    const own = `${L("BUXA.Cat.ThingsIn")} ${c.name}`;
    for (const field of CAT_FIELDS) push(catGroup, { ...entry({ kind: "category", key: c.id, field }, own, L(`BUXA.Cat.Field.${field}`), c.color, "", SVG(CAT_ICON[field])), flatOnly: false, cat: c });
    push(catGroup, { ...entry({ kind: "against", key: c.id, field: "damage" }, `${L("BUXA.Cat.Against")} ${c.name}`, L("BUXA.Cat.Field.damage"), c.color, "", SVG("target")), flatOnly: false, cat: c });
    // Combat dice: advantage or disadvantage on the attack test against it (no amount).
    for (const field of ["advantage", "disadvantage"]) push(catGroup, { ...entry({ kind: "against", key: c.id, field }, L(`BUXA.Cat.Mode.${field}`).replace("{name}", c.name), L("BUXA.Cat.Field.rollMode"), c.color, "", SVG("target")), flatOnly: true, noAmount: true, cat: c });
  }
  for (const g of [attrs, profs, res, combat, catGroup]) if (g.entries.length) groups.push(g);

  const byValue = new Map(all.map((e) => [e.value, e]));
  return {
    groups,
    find: (t) => byValue.get(valueOf(t)) ?? null,
    /** Entries whose name matches every typed word. */
    search: (q) => {
      const words = String(q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
      return groups.map((g) => ({ ...g, entries: g.entries.filter((e) => words.every((w) => `${e.label} ${e.sub}`.toLowerCase().includes(w))) })).filter((g) => g.entries.length);
    }
  };
}

/** The "giveIcons" world setting, read safely (unknown keys and non-text dropped). */
export function readGiveIcons(raw) {
  const stats = {};
  for (const k of STAT_KEYS) {
    const v = raw?.stats?.[k];
    if (typeof v === "string" && v.trim()) stats[k] = v.trim().slice(0, 400);
  }
  // Owner 2026-11-27: the combat stats' colours, changeable in Buxa settings → Icons.
  const colors = {};
  for (const k of STAT_KEYS) if (isHex(raw?.colors?.[k])) colors[k] = raw.colors[k];
  return { schemaVersion: 1, stats, colors };
}
