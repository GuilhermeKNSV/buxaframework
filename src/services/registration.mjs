/**
 * The one place sheets are registered (KNOWN_PITFALLS: registerSheet must be called as a method;
 * an unbound call throws during init because it uses `this.#pending`).
 * Actors: dnd5e sheets stay default (players pick the Buxa sheet per actor). Items: Buxa is the default (items R86).
 */
export const ACTOR_TYPES = ["character", "npc"];

export function registerSheets({ DocumentSheetConfig, Actor, Item, sheets, scope, label }) {
  DocumentSheetConfig.registerSheet(Actor, scope, sheets.ActorSheet, {
    types: ACTOR_TYPES,
    makeDefault: false,
    label: label("BUXA.Sheet.ActorLabel")
  });
  // Items R86: the Buxa item sheet is the default for every item type (each item can still pick another sheet).
  DocumentSheetConfig.registerSheet(Item, scope, sheets.ItemSheet, {
    makeDefault: true,
    label: label("BUXA.Sheet.ItemLabel")
  });
}
