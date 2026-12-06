import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { buildTooltipContext } from "../src/ui/sheets/item-tooltip-context.mjs";
import { prepareItemSheetContext } from "../src/ui/sheets/item-sheet-context.mjs";
import { resourceBreakdown } from "../src/ui/sheets/actor-sheet-context.mjs";
import { defaultItemRules, ITEM_RULES_VERSION } from "../src/core/items/rules.mjs";

const en = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const F = (key, d) => L(key).replace(/\{(\w+)\}/g, (_, k) => d[k]);
const sheetFor = (rules, level = 5) => prepareItemSheetContext({
  item: { name: "Gauntlet", img: "x", typeName: "Loot", weight: 1.5, flagRules: { ...rules, schemaVersion: ITEM_RULES_VERSION }, owned: true, actor: { abilities: {}, level } },
  isGM: false, localize: L, format: F, targetLabel: (t) => t.key
});

describe("item tooltip (items R98)", () => {
  it("name ×N, rarity · type, unmet level, total weight", () => {
    const t = buildTooltipContext(sheetFor({ ...defaultItemRules(), typeLabel: "Gauntlet", requirement: { level: 8 } }), { quantity: 2, weight: 1.5, rarityLabel: "Common", localize: L, format: F });
    expect(t.name).toBe("Gauntlet ×2");
    expect(t.kind).toBe("Common Gauntlet");
    expect(t.level.unmet).toBe(true);
    expect(t.weightText).toBe("3 lb");
  });
  it("passive bonuses carry the PASSIVE tag", () => {
    const rules = { ...defaultItemRules(), increases: [{ id: "a", target: { kind: "attribute", key: "str", field: "value" }, mode: "flat", value: 1, activation: "passive", discovery: "revealed" }] };
    const t = buildTooltipContext(sheetFor(rules), { localize: L, format: F });
    expect(t.lines[0].passiveTag).toBe(L("BUXA.Sheet.Passive"));
  });
  it("an item with nothing configured says so", () => {
    const t = buildTooltipContext(sheetFor(defaultItemRules()), { localize: L, format: F });
    expect(t.empty).toBe(true);
  });
});

describe("resource breakdown (items R85)", () => {
  it("base max, each item (label or PASSIVE), current", () => {
    const b = resourceBreakdown({ label: "Mana", baseMax: 40, value: 30, max: 55, sources: [
      { name: "Ring", passive: true, mode: "flat", value: 10, label: null },
      { name: "Staff", passive: false, mode: "flat", value: 5, label: "Arcane focus" }
    ] }, L);
    expect(b.rows.map((r) => [r.label, r.value, r.tag ?? ""])).toEqual([
      [L("BUXA.Sheet.BaseMax"), "40", ""], ["Ring", "+10", L("BUXA.Sheet.Passive")], ["Staff · Arcane focus", "+5", ""], [L("BUXA.Sheet.Current"), "30", ""]
    ]);
    expect(b.total).toBe("30 / 55");
  });

  it("a missing resource gives an empty breakdown instead of crashing", () => {
    expect(resourceBreakdown(undefined, L)).toEqual({ title: "", rows: [], total: "" });
  });
});
