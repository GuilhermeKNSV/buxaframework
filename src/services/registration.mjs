/**
 * The one place sheets are registered (KNOWN_PITFALLS: registerSheet must be called as a method;
 * an unbound call throws during init because it uses `this.#pending`).
 * Actors: the Buxa sheets are the default (owner 2026-11-30: players too); each actor can still pick another. Items: Buxa is the default (items R86).
 */
export const ACTOR_TYPES = ["character", "npc"];

export function registerSheets({ DocumentSheetConfig, Actor, Item, JournalEntry = null, sheets, scope, label }) {
  DocumentSheetConfig.registerSheet(Actor, scope, sheets.ActorSheet, {
    types: ["character"],
    makeDefault: true,
    label: label("BUXA.Sheet.ActorLabel")
  });
  // NPCs: the Buxa NPC sheet is the default (spec sheets R2); each NPC can still pick another sheet.
  if (sheets.NpcSheet) {
    DocumentSheetConfig.registerSheet(Actor, scope, sheets.NpcSheet, {
      types: ["npc"],
      makeDefault: true,
      label: label("BUXA.Sheet.NpcLabel")
    });
  }
  // Items R86: the Buxa item sheet is the default for every item type (each item can still pick another sheet).
  DocumentSheetConfig.registerSheet(Item, scope, sheets.ItemSheet, {
    makeDefault: true,
    label: label("BUXA.Sheet.ItemLabel")
  });
  // Board 96 A: journals open in the Buxa codex (each journal can still pick Foundry's sheet).
  if (JournalEntry && sheets.JournalSheet) DocumentSheetConfig.registerSheet(JournalEntry, scope, sheets.JournalSheet, { makeDefault: true, label: label("BUXA.Jr.SheetLabel") });
}
