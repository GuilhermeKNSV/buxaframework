import { describe, it, expect } from "vitest";
import { rememberedChoices } from "../src/core/creation/new-document.mjs";

// The New window starts on last time's choices (localStorage "bxf-new-last"); a damaged value must not stick.
describe("new document: remembered choices", () => {
  it("keeps valid choices", () => {
    expect(rememberedChoices({ rarity: "epic", skill: "magic" }, ["rarity", "skill"])).toEqual({ rarity: "epic", skill: "magic" });
    expect(rememberedChoices({ rarity: "rare", start: "hot", nature: "helpful" }, ["rarity", "start", "nature"])).toEqual({ rarity: "rare", start: "hot", nature: "helpful" });
    expect(rememberedChoices({ preset: "type:npc" }, ["preset"])).toEqual({ preset: "type:npc" });
  });
  it("drops a bad rarity, kind, start or nature so the defaults stay", () => {
    expect(rememberedChoices({ rarity: "mythic-ish", skill: "weapon" }, ["rarity", "skill"])).toEqual({});
    expect(rememberedChoices({ rarity: 3, start: "nuke", nature: "evil" }, ["rarity", "start", "nature"])).toEqual({});
    expect(rememberedChoices({ preset: "" }, ["preset"])).toEqual({});
  });
  it("survives a stored value that is not an object", () => {
    expect(rememberedChoices(null, ["rarity"])).toEqual({});
    expect(rememberedChoices("epic", ["rarity"])).toEqual({});
  });
});
