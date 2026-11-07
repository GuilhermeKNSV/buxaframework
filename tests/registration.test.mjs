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

  it("registers actor and item sheets as method calls, not default", () => {
    registerSheets(args());
    const ids = DocumentSheetConfigStub.pending.map((p) => p.id);
    expect(ids).toEqual(["buxaframework.BuxaActorSheet", "buxaframework.BuxaItemSheet"]);
    const actor = DocumentSheetConfigStub.pending[0];
    expect(actor.documentClass).toBe(Actor);
    expect(actor.types).toEqual(ACTOR_TYPES);
    expect(DocumentSheetConfigStub.pending.every((p) => p.makeDefault === false)).toBe(true);
    expect(actor.label).toBe("BUXA.Sheet.ActorLabel");
  });
});
