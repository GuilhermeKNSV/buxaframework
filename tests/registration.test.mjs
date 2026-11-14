import { describe, it, expect } from "vitest";
import { registerSheets, ACTOR_TYPES } from "../src/services/registration.mjs";
import { SETTING_DEFINITIONS } from "../src/data/settings.mjs";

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
  sheets: { ActorSheet: BuxaActorSheet, NpcSheet: class BuxaNpcSheet extends BuxaActorSheet {}, ItemSheet: BuxaItemSheet },
  scope: "buxaframework",
  label: (key) => key
});

describe("sheet registration", () => {
  it("the stub really rejects unbound calls (guards the test itself)", () => {
    const { registerSheet } = DocumentSheetConfigStub;
    expect(() => registerSheet(Actor, "x", BuxaActorSheet)).toThrow(TypeError);
  });

  it("registers sheets as method calls; Buxa is the default NPC and item sheet", () => {
    registerSheets(args());
    const ids = DocumentSheetConfigStub.pending.map((p) => p.id);
    expect(ids).toEqual(["buxaframework.BuxaActorSheet", "buxaframework.BuxaNpcSheet", "buxaframework.BuxaItemSheet"]);
    const actor = DocumentSheetConfigStub.pending[0];
    expect(actor.documentClass).toBe(Actor);
    expect(actor.types).toEqual(["character"]);
    expect(DocumentSheetConfigStub.pending[1].types).toEqual(["npc"]);
    expect(ACTOR_TYPES).toContain("npc");
    // Characters stay on the dnd5e sheet by default; NPCs (sheets R2) and items (items R86) default to Buxa.
    expect(DocumentSheetConfigStub.pending.map((p) => p.makeDefault)).toEqual([false, true, true]);
    expect(actor.label).toBe("BUXA.Sheet.ActorLabel");
  });
});

describe("every versioned setting reads back (bug 2026-11-14: sidebar layout broke the sidebar)", () => {
  it("normalize returns { value, errors } for its own default", () => {
    for (const [key, def] of Object.entries(SETTING_DEFINITIONS)) {
      if (!def.versions) continue;
      const d = typeof def.default === "function" ? def.default() : def.default;
      const r = def.normalize(structuredClone(d));
      expect(Array.isArray(r?.errors), key).toBe(true);
      expect(r.value, key).toBeDefined();
    }
  });
});
