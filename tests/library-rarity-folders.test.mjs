import { describe, it, expect } from "vitest";
import { rarityFolderNames } from "../src/core/media/library.mjs";

describe("rarity folder names", () => {
  it("a label with a slash makes one folder, not a nested path", () => {
    const names = rarityFolderNames(["Common", "Rare/Epic", "Legendary"]);
    expect(names).toEqual(["Common", "Rare Epic", "Legendary"]);
    expect(names.every((n) => !n.includes("/"))).toBe(true);
  });
  it("skips folders already there, empty labels and repeats", () => {
    expect(rarityFolderNames(["Common", "///", "rare", "Rare", "Uncommon"], new Set(["common"]))).toEqual(["rare", "Uncommon"]);
  });
  it("matches an existing folder by its safe name", () => {
    expect(rarityFolderNames(["Rare/Epic"], new Set(["rare epic"]))).toEqual([]);
  });
});
