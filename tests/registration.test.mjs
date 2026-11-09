import { describe, it, expect } from "vitest";
import { registerSheets, ACTOR_TYPES } from "../src/services/registration.mjs";

// Faithful to V14: registerSheet is static and uses `this.#pending` before game.ready,
// so an unbound call throws (the legacy crash).
class DocumentSheetConfigStub {
  static #pending = [];
  static registerSheet(documentClass, scope, sheetClass, options = {}) {
    this.#pending.push({ documentClass, id: `${scope}.${sheetClass.name}`, ...options });
  }
  static get pending() { return this.#pending; }
}
class Actor {}
class Item {}
class BuxaActorSheet {}
class BuxaItemSheet {}

const args = () => ({
  DocumentSheetConfig: DocumentSheetConfigStub,
  Actor,
  Item,
  sheets: { ActorSheet: BuxaActorSheet, ItemSheet: BuxaItemSheet },
  scope: "buxaframework",
  label: (key) => key
});

describe("sheet registration", () => {
  it("the stub really rejects unbound calls (guards the test itself)", () => {
    const { registerSheet } = DocumentSheetConfigStub;
    expect(() => registerSheet(Actor, "x", BuxaActorSheet)).toThrow(TypeError);
  });

  it("registers actor and item sheets as method calls; Buxa is the default item sheet", () => {
    registerSheets(args());
    const ids = DocumentSheetConfigStub.pending.map((p) => p.id);
    expect(ids).toEqual(["buxaframework.BuxaActorSheet", "buxaframework.BuxaItemSheet"]);
    const actor = DocumentSheetConfigStub.pending[0];
    expect(actor.documentClass).toBe(Actor);
    expect(actor.types).toEqual(ACTOR_TYPES);
    // Actors stay on the dnd5e sheet by default; the Buxa item sheet is the default for items (items R86).
    expect(DocumentSheetConfigStub.pending.map((p) => p.makeDefault)).toEqual([false, true]);
    expect(actor.label).toBe("BUXA.Sheet.ActorLabel");
  });
});
