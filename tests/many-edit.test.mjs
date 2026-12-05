import { describe, it, expect } from "vitest";
import { defaultItemRules, validateItemRules, ITEM_RULES_VERSION } from "../src/core/items/rules.mjs";
import { editableRules, manyBase, mixedPaths, isMixed, manyChanges, changeCount, applyMany, revertChange, categoryCounts } from "../src/core/items/many-edit.mjs";

const item = (extra) => editableRules({ ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION, ...extra });

describe("edit many items at once (board 108 A)", () => {
  const list = [item({ rarity: "common", typeLabel: "Ore", categories: ["metal"] }), item({ rarity: "rare", typeLabel: "Ore", categories: ["crafting"] }), item({ rarity: "common", typeLabel: "Ore" })];

  it("starts from the first item with every category any of them has", () => {
    const base = manyBase(list);
    expect(base.categories).toEqual(["metal", "crafting"]);
    expect(categoryCounts(list).get("metal")).toBe(1);
  });

  it("knows which values differ between the items", () => {
    const mixed = mixedPaths(list);
    expect(isMixed(mixed, "rarity")).toBe(true);
    expect(isMixed(mixed, "typeLabel")).toBe(false);
    expect(mixed.has("categories")).toBe(false);
  });

  it("writes only what was changed; everything else stays as each item has it", () => {
    const base = manyBase(list);
    const draft = { ...base, typeLabel: "Material", stackMax: 20, categories: [...base.categories, "ore"].filter((c) => c !== "metal") };
    const c = manyChanges(base, draft);
    expect(c.set.map((x) => x.path).sort()).toEqual(["stackMax", "typeLabel"]);
    expect(c.add).toEqual(["ore"]);
    expect(c.remove).toEqual(["metal"]);
    expect(changeCount(c)).toBe(4);
    const out = list.map((r) => applyMany(r, c));
    expect(out.map((r) => r.rarity)).toEqual(["common", "rare", "common"]);
    expect(out.every((r) => r.typeLabel === "Material" && r.stackMax === 20)).toBe(true);
    expect(out.map((r) => r.categories)).toEqual([["ore"], ["crafting", "ore"], ["ore"]]);
    for (const r of out) expect(validateItemRules({ ...r, schemaVersion: ITEM_RULES_VERSION })).toEqual([]);
  });

  it("a footer ✕ undoes one change", () => {
    const base = manyBase(list);
    let draft = { ...base, typeLabel: "Material", categories: [...base.categories, "ore"] };
    draft = revertChange(base, draft, "typeLabel");
    draft = revertChange(base, draft, "cat:ore");
    expect(changeCount(manyChanges(base, draft))).toBe(0);
  });

  it("a field set back to how it started is no longer a change", () => {
    const base = manyBase(list);
    expect(changeCount(manyChanges(base, { ...base }))).toBe(0);
  });
});

import { clearedRules } from "../src/core/items/many-edit.mjs";
describe("Clear item (owner 2026-12-05)", () => {
  it("keep: a new item's rules with the same rarity; all: the world's new-item rarity; a skill stays a skill", () => {
    const busy = item({ rarity: "epic", typeLabel: "Ore", dice: [], categories: ["metal"] });
    const kept = clearedRules(busy, "keep", { rarity: "common" });
    expect(kept.rarity).toBe("epic");
    expect(kept.typeLabel).toBe("");
    expect(kept.categories).toBeUndefined();
    expect(validateItemRules({ ...kept, schemaVersion: ITEM_RULES_VERSION })).toEqual([]);
    expect(clearedRules(busy, "all", { rarity: "rare" }).rarity).toBe("rare");
    expect(clearedRules({ ...busy, kind: "passive" }, "all").kind).toBe("passive");
  });
});
