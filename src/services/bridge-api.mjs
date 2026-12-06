import { MODULE_ID } from "../data/module.mjs";
import { defaultItemRules, validateItemRules, ITEM_RULES_VERSION } from "../core/items/rules.mjs";
import { RARITIES } from "../core/rarity.mjs";

/**
 * The read-only door other modules use (board 74, owner 2026-11-23): the Buxa AI Bridge add-on checks and previews
 * items with Buxa's own rules through this, and never reaches into Buxa's code. It writes nothing.
 * Version 1. A change that breaks callers raises apiVersion; callers refuse a version they do not know.
 */
export function createBridgeApi({ cardHtml }) {
  return Object.freeze({
    apiVersion: 1,
    moduleId: MODULE_ID,
    rulesVersion: ITEM_RULES_VERSION,
    rarities: Object.freeze([...RARITIES]),
    /** A fresh copy of the default item rules. */
    defaultItemRules: () => defaultItemRules(),
    /** Problems as "field: message"; empty when valid. */
    validateItemRules: (rules) => validateItemRules(rules),
    /** The Buxa hover card HTML of an item document (saved or not); empty text for something that is not an item. */
    cardHtml: async (item) => (item && typeof item === "object" ? cardHtml(item) : "")
  });
}
