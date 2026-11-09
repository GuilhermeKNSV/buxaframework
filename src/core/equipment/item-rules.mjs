/**
 * Equipment parts of an item's rules (spec equipment R4, R9, R10, R42). Pure.
 * rules.equip   = { enabled, any, types: [slotType, ...] }   missing → the item cannot be equipped
 * rules.grants  = { cells: 0-300, unlocks: [slotId, ...] }    only while in an active equipment position
 */
import { isPlainObject } from "../deep.mjs";
import { SLOT_TYPES } from "./layout.mjs";
import { validateEquipArt } from "./art.mjs";

export const GRANT_LIMITS = Object.freeze({ cells: 300, unlocks: 40 });

export function validateEquipRules(rules, err) {
  validateEquipArt(rules.equipArt, err);
  if (rules.equip !== undefined && rules.equip !== null) {
    const e = rules.equip;
    if (!isPlainObject(e)) err("equip", "object or none");
    else {
      if (typeof e.enabled !== "boolean") err("equip.enabled", "on or off");
      if (typeof e.any !== "boolean") err("equip.any", "on or off");
      if (!Array.isArray(e.types) || e.types.some((t) => !(t in SLOT_TYPES)) || new Set(e.types).size !== e.types.length) err("equip.types", "known slot types, each once");
    }
  }
  if (rules.grants !== undefined && rules.grants !== null) {
    const g = rules.grants;
    if (!isPlainObject(g)) err("grants", "object or none");
    else {
      if (!(Number.isInteger(g.cells) && g.cells >= 0 && g.cells <= GRANT_LIMITS.cells)) err("grants.cells", `0 to ${GRANT_LIMITS.cells} cells`);
      if (!Array.isArray(g.unlocks) || g.unlocks.length > GRANT_LIMITS.unlocks || g.unlocks.some((id) => typeof id !== "string" || !id || id.length > 40)) err("grants.unlocks", `up to ${GRANT_LIMITS.unlocks} slot ids`);
    }
  }
}

/**
 * Default slots from the dnd5e item type, for items whose Buxa rules say nothing about equipping (deep
 * customization: a sensible default, overridden by the item's own `equip`; `enabled: false` turns it off).
 * dnd5e 6.0.5: item.type, system.type.value (ItemTypeField; DND5E.armorTypes, miscEquipmentTypes, consumableTypes).
 */
export function nativeEquipTypes(docType, subtype) {
  if (docType === "weapon") return ["weapon", "offhand"];
  if (docType === "container") return ["backpack"];
  if (docType === "equipment") {
    if (["light", "medium", "heavy", "natural"].includes(subtype)) return ["chestplate"];
    return ({ shield: ["offhand"], ring: ["ring"], trinket: ["necklace", "misc"], rod: ["weapon", "offhand"], wand: ["weapon", "offhand"],
      clothing: ["cape", "chestplate", "helmet", "gloves", "boots", "belt", "pants", "mask"], wondrous: "any" })[subtype] ?? null;
  }
  if (docType === "consumable") return ({ potion: ["potion"], scroll: ["scroll", "misc"] })[subtype] ?? ["misc"];
  return null;
}

/** What the equipment engine needs from an item's rules (and its dnd5e type, for the default). */
export function equipModelOf(rules, native = null) {
  const e = rules?.equip;
  const g = rules?.grants;
  const fallback = !e && native ? nativeEquipTypes(native.type, native.subtype) : null;
  return {
    equip: e ? (e.enabled === true ? { any: e.any === true, types: Array.isArray(e.types) ? e.types : [] } : null)
      : fallback === "any" ? { any: true, types: [] } : fallback ? { any: false, types: fallback } : null,
    grants: { cells: Number.isInteger(g?.cells) ? g.cells : 0, unlocks: Array.isArray(g?.unlocks) ? g.unlocks : [] },
    level: Number.isInteger(rules?.requirement?.level) ? rules.requirement.level : 0
  };
}
