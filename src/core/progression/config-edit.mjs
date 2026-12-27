/**
 * Edits for the Player Sheet settings draft (spec progression R44-R55, R61-R64). Pure:
 * every function returns a new config. Built-in entries (name field, HP, Mana) cannot be removed.
 */
import { deepClone } from "../deep.mjs";
import { newAttribute, newResource, newProficiency, defaultTiers } from "./config.mjs";
import { recalculate } from "./actions.mjs";
import { newCalculated } from "./calculated.mjs";

/** Where each editable list lives in the config. */
export const LISTS = Object.freeze({
  fields: ["fields"], resources: ["resources"], attributes: ["attributes"],
  proficiencies: ["proficiencies", "entries"], tiers: ["rebirthTiers"], calculated: ["calculated"],
  // Board 118 A: proficiency groups (Combat, Knowledge…).
  profGroups: ["proficiencies", "groups"]
});
const LOCKED = { fields: ["name"], resources: ["hp", "mp"] };

const listOf = (cfg, key) => LISTS[key].reduce((o, k) => o[k], cfg);
function withList(cfg, key, fn) {
  const out = deepClone(cfg);
  if (key === "calculated" && !Array.isArray(out.calculated)) out.calculated = [];
  if (key === "profGroups" && !Array.isArray(out.proficiencies.groups)) out.proficiencies.groups = [];
  const path = LISTS[key];
  const parent = path.slice(0, -1).reduce((o, k) => o[k], out);
  parent[path.at(-1)] = fn(parent[path.at(-1)]);
  return out;
}

function freeId(list, base) {
  const ids = new Set(list.map((e) => e.id));
  let n = 1;
  while (ids.has(`${base}${n}`)) n += 1;
  return `${base}${n}`;
}

/** Add a new entry with the documented defaults (R61): new field width 6, new resource colour, "◆", Roman tiers. */
export function addEntry(cfg, key) {
  return withList(cfg, key, (list) => {
    if (key === "fields") return [...list, { id: freeId(list, "field"), label: "New field", width: 6 }];
    if (key === "resources") return [...list, newResource(freeId(list, "res"), "New resource")];
    if (key === "attributes") return [...list, newAttribute(freeId(list, "attr"), "New attribute", "str")];
    if (key === "proficiencies") return [...list, newProficiency(freeId(list, "prof"), "New proficiency", "")];
    if (key === "profGroups") return [...list, { id: freeId(list, "grp"), label: "New group" }];
    // ADR 0018: a named formula.
    if (key === "calculated") return [...list, newCalculated(freeId(list, "calc"))];
    if (key === "tiers") {
      const roman = defaultTiers()[list.length]?.tag ?? String(list.length + 1);
      return [...list, { rarity: list.at(-1)?.rarity ?? "uncommon", tag: roman }];
    }
    return list;
  });
}

export const canRemove = (cfg, key, id) => {
  if (LOCKED[key]?.includes(id)) return false;
  if (key === "tiers") return listOf(cfg, key).length > 1;
  return true;
};

/** Remove by id (tiers by index). Proficiency links and other-stat links to a removed attribute/resource are cleared. */
export function removeEntry(cfg, key, id) {
  if (!canRemove(cfg, key, id)) return cfg;
  let out = withList(cfg, key, (list) => (key === "tiers" ? list.filter((_, i) => String(i) !== String(id)) : list.filter((e) => e.id !== id)));
  if (key === "attributes") {
    out.proficiencies.entries = out.proficiencies.entries.map((p) => (p.attributeId === id ? { ...p, attributeId: "" } : p));
    if (out.otherStats.initiative.attributeId === id) out.otherStats.initiative.attributeId = "";
  }
  if (key === "resources" && out.otherStats.damageReduction.resourceId === id) out.otherStats.damageReduction.resourceId = "hp";
  // A removed group lets its proficiencies go back to no group.
  if (key === "profGroups") out.proficiencies.entries = out.proficiencies.entries.map((p) => (p.group === id ? { ...p, group: "" } : p));
  return out;
}

/** Move an entry up (-1) or down (+1). */
export function moveEntry(cfg, key, id, delta) {
  return withList(cfg, key, (list) => {
    const i = key === "tiers" ? Number(id) : list.findIndex((e) => e.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= list.length) return list;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });
}

/** Put a list in the order of `ids` (dragged in the settings); an id it does not know is skipped, a missing one stays last. */
export function reorderEntries(cfg, key, ids) {
  const at = (e) => { const i = ids.indexOf(e.id); return i < 0 ? ids.length : i; };
  return withList(cfg, key, (list) => [...list].sort((a, b) => at(a) - at(b)));
}

/** dnd5e links already used by another resource (R56): offered greyed out. */
export function takenLinks(cfg, exceptId) {
  return new Set(cfg.resources.filter((r) => r.id !== exceptId && r.link !== "buxa").map((r) => r.link));
}

/**
 * What saving `next` would do to each actor (R54, owner answer 17): refunds and revoked rebirths.
 * @param {Array<{ name: string, ledger: object, bonusFor: Function }>} actors
 */
export function configImpact(next, actors) {
  const affected = [];
  for (const a of actors) {
    const r = recalculate(next, a.ledger, a.bonusFor);
    if (!r.changed) continue;
    affected.push({
      name: a.name,
      refunded: r.refunds.reduce((s, x) => s + x.amount, 0),
      revoked: r.revoked.reduce((s, x) => s + x.count, 0)
    });
  }
  return affected;
}
