/**
 * The one place sheets are registered (KNOWN_PITFALLS: registerSheet must be called as a method;
 * an unbound call throws during init because it uses `this.#pending`).
 * Not default yet: dnd5e sheets stay default until the owner switches per actor/item.
 */
export const ACTOR_TYPES = ["character", "npc"];

export function registerSheets({ DocumentSheetConfig, Actor, Item, sheets, scope, label }) {
  DocumentSheetConfig.registerSheet(Actor, scope, sheets.ActorSheet, {
    types: ACTOR_TYPES,
    makeDefault: false,
    label: label("BUXA.Sheet.ActorLabel")
  });
  DocumentSheetConfig.registerSheet(Item, scope, sheets.ItemSheet, {
    makeDefault: false,
    label: label("BUXA.Sheet.ItemLabel")
  });
}
