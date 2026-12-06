import { describe, it, expect } from "vitest";
import { nodeColor } from "../src/core/trees/tree.mjs";
import { importTree } from "../src/core/trees/share.mjs";

const file = (rarity) => JSON.stringify({ format: "buxa-skill-tree", version: 1, tree: { name: "T", nodes: { a: { x: 0, y: 0, rarity } } } });

describe("tree import: node rarity", () => {
  it("an unknown rarity is read as common, never kept as is", () => {
    for (const bad of ["constructor", "toString", "__proto__", "bogus"]) {
      const r = importTree(file(bad));
      expect(r.ok).toBe(true);
      expect(r.tree.nodes.a.rarity).toBe("common");
      expect(typeof nodeColor(r.tree.nodes.a, "#d9b25a")).toBe("string");
    }
  });
  it("a known rarity stays", () => {
    expect(importTree(file("epic")).tree.nodes.a.rarity).toBe("epic");
  });
  it("nodeColor never returns a non-colour for an odd rarity", () => {
    expect(nodeColor({ rarity: "constructor" }, "#d9b25a")).toBe("#d9b25a");
  });
});
