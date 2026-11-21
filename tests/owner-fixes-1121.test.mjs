import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { RARITIES, RARITY_HEX, rarityOfName } from "../src/core/rarity.mjs";
import { scanFolder } from "../src/core/media/library.mjs";
import { nodeColor } from "../src/core/trees/tree.mjs";
import { groupBox } from "../src/core/trees/edit.mjs";

describe("owner fixes 2026-11-21", () => {
  it("canvas rarity colours match the design tokens", () => {
    const css = readFileSync(new URL("../styles/tokens.css", import.meta.url), "utf8");
    for (const r of RARITIES) {
      const name = r === "secret" ? "secret-edge" : r;
      const m = css.match(new RegExp(`--bxf-rarity-${name}: *(#[0-9a-fA-F]{6})`));
      expect(m?.[1].toLowerCase(), r).toBe(RARITY_HEX[r]);
    }
  });

  it("folder names map to rarities (id or shown name, any case)", () => {
    expect(rarityOfName(" Legendary ")).toBe("legendary");
    expect(rarityOfName("Lendário", { legendary: "Lendário" })).toBe("legendary");
    expect(rarityOfName("Swords")).toBeNull();
    expect(rarityOfName("")).toBeNull();
  });

  it("node border: own colour, then rarity (not common), then the tree's", () => {
    expect(nodeColor({ color: "#123456", rarity: "epic" }, "#ffffff")).toBe("#123456");
    expect(nodeColor({ color: "", rarity: "uncommon" }, "#ffffff")).toBe(RARITY_HEX.uncommon);
    expect(nodeColor({ color: "", rarity: "common" }, "#ffffff")).toBe("#ffffff");
  });

  it("a new group is centred on the selected nodes", () => {
    const tree = { nodes: { a: { x: 100, y: 0 }, b: { x: 300, y: 200 } } };
    const g = groupBox(tree, ["a", "b"], 0, 0);
    expect(g.x + g.w / 2).toBe(200);
    expect(g.y + g.h / 2).toBe(100);
    const one = groupBox({ nodes: { a: { x: 50, y: 50 } } }, ["a"], 0, 0);
    expect(one.x + one.w / 2).toBe(50);
    expect(groupBox(tree, [], 10, 10)).toEqual({ x: -150, y: -150, w: 320, h: 320 });
  });

  it("folder scan reads several folders at once and keeps breadth-first order", async () => {
    const fs = { "": { dirs: ["a", "b"], files: ["0.png"] }, a: { dirs: ["a/c"], files: ["a/1.png"] }, b: { dirs: [], files: ["b/2.png"] }, "a/c": { dirs: [], files: ["a/c/3.png"] } };
    let live = 0;
    let most = 0;
    const browse = async (d) => { live++; most = Math.max(most, live); await new Promise((r) => setTimeout(r, 5)); live--; return fs[d]; };
    const r = await scanFolder(browse, "");
    expect(r.images).toEqual(["0.png", "a/1.png", "b/2.png", "a/c/3.png"]);
    expect(most).toBe(2);
  });
});
