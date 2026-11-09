/**
 * Equipment parts of an item's rules (spec equipment R4, R9, R10, R42). Pure.
 * rules.equip   = { enabled, any, types: [slotType, ...] }   missing → the item cannot be equipped
 * rules.grants  = { cells: 0-300, unlocks: [slotId, ...] }    only while in an active equipment position
 */
import { isPlainObject } from "../deep.mjs";
import { SLOT_TYPES } from "./layout.mjs";

export const GRANT_LIMITS = Object.freeze({ cells: 300, unlocks: 40 });

export function validateEquipRules(rules, err) {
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

/** What the equipment engine needs from an item's rules. */
export function equipModelOf(rules) {
  const e = rules?.equip;
  const g = rules?.grants;
  return {
    equip: e && e.enabled === true ? { any: e.any === true, types: Array.isArray(e.types) ? e.types : [] } : null,
    grants: { cells: Number.isInteger(g?.cells) ? g.cells : 0, unlocks: Array.isArray(g?.unlocks) ? g.unlocks : [] },
    level: Number.isInteger(rules?.requirement?.level) ? rules.requirement.level : 0
  };
}
