import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { buildPacks } from "../tools/build-packs.mjs";
import { readItemRules } from "../src/core/items/rules.mjs";

// Starter compendiums (owner 2026-11-15): basic ready-to-use Buxa items, Common to Epic.
describe("starter compendiums", () => {
  const packs = buildPacks();
  const manifest = JSON.parse(readFileSync("module.json", "utf8"));
  it("every item is a valid Buxa item (it shows in Buxa pickers), Common to Epic only", () => {
    for (const { built } of packs) for (const { doc, problems } of built) {
      expect(problems, `${doc.name}`).toEqual([]);
      expect(readItemRules(doc.flags.buxaframework.item), doc.name).not.toBeNull();
      expect(["common", "uncommon", "rare", "epic"]).toContain(doc.flags.buxaframework.item.rarity);
    }
  });
  it("ids are unique and stable; names are unique in each pack", () => {
    const ids = packs.flatMap(({ built }) => built.map(({ doc }) => doc._id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const { pack, built } of packs) expect(new Set(built.map(({ doc }) => doc.name)).size, pack.name).toBe(built.length);
    expect(ids.every((id) => /^[A-Za-z0-9]{16}$/.test(id))).toBe(true);
  });
  it("module.json lists every pack in the Buxa folder, and each .db is built from the current list", () => {
    for (const { pack, built } of packs) {
      const entry = manifest.packs.find((p) => p.name === pack.name);
      expect(entry, pack.name).toMatchObject({ type: "Item", system: "dnd5e", path: `packs/${pack.name}` });
      expect(manifest.packFolders[0].packs).toContain(pack.name);
      expect(existsSync(`packs/${pack.name}.db`), `${pack.name}.db (run node tools/build-packs.mjs)`).toBe(true);
      // Foundry rewrites the file in its own order when it first imports it: compare the items, not the order.
      const lines = (t) => t.split(/\r?\n/).filter(Boolean).sort();
      expect(lines(readFileSync(`packs/${pack.name}.db`, "utf8"))).toEqual(lines(built.map(({ doc }) => JSON.stringify(doc)).join("\n")));
    }
  });
});
