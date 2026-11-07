import { TEMPLATE_ROOT } from "../../data/module.mjs";

/**
 * Builds the sheet classes from Foundry's application namespace (passed in, so nothing
 * touches Foundry globals at import time). M0: empty shells that prove registration works.
 */
export function createSheetClasses({ api, sheets }) {
  const { HandlebarsApplicationMixin } = api;

  class BuxaActorSheet extends HandlebarsApplicationMixin(sheets.ActorSheetV2) {
    static DEFAULT_OPTIONS = { classes: ["bxf", "bxf-sheet"], position: { width: 640, height: 520 } };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/actor-sheet.hbs` } };
  }

  class BuxaItemSheet extends HandlebarsApplicationMixin(sheets.ItemSheetV2) {
    static DEFAULT_OPTIONS = { classes: ["bxf", "bxf-sheet"], position: { width: 480, height: 420 } };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/item-sheet.hbs` } };
  }

  return { ActorSheet: BuxaActorSheet, ItemSheet: BuxaItemSheet };
}
