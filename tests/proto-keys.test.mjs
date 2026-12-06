import { describe, it, expect, afterEach } from "vitest";
import { readHotbar, applyAction, slotsOf, placesOf, HOTBAR_VERSION } from "../src/core/hotbar/hotbar.mjs";
import { resolveDice } from "../src/core/items/dice.mjs";

describe("hotbar: prototype keys are plain keys", () => {
  afterEach(() => { delete Object.t1; delete Object.prototype.t1; });
  it("a stored __proto__ actor or tab never becomes a prototype", () => {
    const flag = { schemaVersion: HOTBAR_VERSION, bindings: JSON.parse('{"__proto__": {"t1": {"0,0": "x"}}, "A": {"__proto__": {"0,0": "y"}}}') };
    const h = readHotbar(flag);
    expect(Object.getPrototypeOf(h.bindings)).toBe(Object.prototype);
    expect(slotsOf(h, "B", "t1").some((s) => s.itemId)).toBe(false);
    expect(slotsOf(h, "A", "t1").some((s) => s.itemId)).toBe(false);
  });
  it("assigning for an actor named like an Object member writes its own entry, not Object's", () => {
    const res = applyAction({ schemaVersion: HOTBAR_VERSION }, { type: "assign", actor: "constructor", tab: "t1", key: "0,0", itemId: "i1" });
    expect(res.ok).toBe(true);
    expect(Object.t1).toBeUndefined();
    expect(Object.hasOwn(res.value.bindings, "constructor")).toBe(true);
    expect(slotsOf(res.value, "constructor", "t1")[0].itemId).toBe("i1");
    expect(placesOf(res.value, "constructor", "i1")).toEqual([{ tab: "t1", key: "0,0" }]);
    expect(slotsOf(readHotbar({ schemaVersion: HOTBAR_VERSION }), "toString", "t1")[0].itemId).toBe(null);
  });
});

describe("dice: an Also-add proficiency named like an Object member", () => {
  it("one the owner does not have adds 0 instead of blocking", () => {
    const stats = { attributes: {}, proficiencies: {} };
    const entry = { mode: "fixed", count: 1, faces: 6, bonus: 0, modifier: { kind: "none" }, also: { kind: "proficiency", key: "toString" } };
    expect(resolveDice(entry, stats)).toMatchObject({ known: true, flat: 0 });
  });
});
