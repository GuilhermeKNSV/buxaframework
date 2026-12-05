import { describe, it, expect } from "vitest";
import { shownHp } from "../src/ui/combat/shown-hp.mjs";

describe("combat views show the sheet's HP (owner 2026-12-05)", () => {
  const actor = { system: { attributes: { hp: { value: 0, max: 20 } } } };
  it("reads Buxa's HP resource (the one linked to dnd5e HP), not dnd5e's raw numbers", () => {
    const progression = { state: () => ({ cfg: { resources: [{ id: "health", link: "hp" }, { id: "mp", link: "buxa" }] }, resources: [{ id: "health", value: 20, max: 20 }, { id: "mp", value: 3, max: 5 }] }) };
    expect(shownHp(actor, progression)).toEqual({ id: "health", value: 20, max: 20 });
  });
  it("falls back to dnd5e when Buxa cannot read the actor; nothing for no actor", () => {
    expect(shownHp(actor, { state: () => { throw new Error("x"); } })).toEqual({ id: null, value: 0, max: 20 });
    expect(shownHp(null, null)).toBeNull();
  });
});
