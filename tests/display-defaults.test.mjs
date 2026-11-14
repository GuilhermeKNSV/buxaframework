import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  defaultItemDisplay, normalizeItemDisplay, resolveItemDisplay, resolveLineDisplay, overrideCounts, seedFromLegacySwitches
} from "../src/core/items/display-defaults.mjs";
import { itemDisplayChoices, lineDisplayChoices, DEFAULT_VALUE } from "../src/ui/apps/display-choices.mjs";
import { prepareItemDisplayView } from "../src/ui/apps/item-display-settings-context.mjs";

const en = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
const L = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const F = (key, d) => L(key).replace(/\{(\w+)\}/g, (_, k) => d[k]);

describe("item display: line → item → world → built-in (ADR 0015)", () => {
  it("built-in values are today's look", () => {
    const d = resolveItemDisplay(undefined);
    expect(d).toMatchObject({ flavor: true, tint: "normal", ranges: true, framedArt: false, weightUnit: "lb", gmTags: true });
  });
  it("the world default applies when the item has no choice", () => {
    const world = { ...defaultItemDisplay(), item: { ...defaultItemDisplay().item, flavor: false, tint: "strong" } };
    expect(resolveItemDisplay({}, world)).toMatchObject({ flavor: false, tint: "strong" });
  });
  it("the item's own choice wins over the world", () => {
    const world = { ...defaultItemDisplay(), item: { ...defaultItemDisplay().item, flavor: false } };
    expect(resolveItemDisplay({ flavor: true }, world).flavor).toBe(true);
  });
  it("weight unit is world-only and GM tags a client choice", () => {
    const world = { ...defaultItemDisplay(), weightUnit: "kg" };
    const d = resolveItemDisplay({ weightUnit: "lb", gmTags: true }, world, { gmTags: false });
    expect([d.weightUnit, d.gmTags]).toEqual(["kg", false]);
  });
  it("a line's own choice wins over the world line default", () => {
    const world = { ...defaultItemDisplay(), line: { ...defaultItemDisplay().line, lockedValue: "mask" } };
    expect(resolveLineDisplay({}, world).lockedValue).toBe("mask");
    expect(resolveLineDisplay({ lockedValue: "show" }, world).lockedValue).toBe("show");
  });
});

describe("item display world setting", () => {
  it("fills missing parts and accepts the defaults", () => {
    const { value, errors } = normalizeItemDisplay({ item: { flavor: false } });
    expect(errors).toEqual([]);
    expect(value.item.flavor).toBe(false);
    expect(value.newItem.stackSize).toBe(99);
  });
  it("reports bad values", () => {
    const { errors } = normalizeItemDisplay({ item: { tint: "loud", flavor: "yes" }, newItem: { stackSize: 0, rarity: "x" }, weightUnit: "st" });
    expect(errors.length).toBe(5);
  });
  it("the two M2 switches seed the defaults once", () => {
    const d = seedFromLegacySwitches({ frameItemImages: true, showDiceRanges: false });
    expect([d.item.framedArt, d.item.ranges]).toEqual([true, false]);
  });
  it("counts items and lines with their own choice", () => {
    const counts = overrideCounts([
      { display: { flavor: false }, increases: [{ show: { lockedValue: "mask" } }], effects: [], dice: [{ range: "hide" }] },
      { display: { flavor: true, tint: "strong" }, increases: [], effects: [{ show: { hiddenStyle: "invisible" } }], dice: [] },
      null
    ]);
    expect(counts).toMatchObject({ "item.flavor": 2, "item.tint": 1, "line.lockedValue": 1, "line.hiddenStyle": 1, "item.ranges": 1 });
  });
});

describe("item config: World default (X) is the first choice", () => {
  const world = { ...defaultItemDisplay(), item: { ...defaultItemDisplay().item, weight: false, tint: "subtle" } };
  it("says what the world default is and is selected when the item has no choice", () => {
    const c = itemDisplayChoices({ draft: { dice: [] }, world, localize: L, format: F });
    expect(c.weight[0]).toMatchObject({ value: DEFAULT_VALUE, selected: true, label: "World default (Off)" });
    expect(c.tint[0].label).toBe("World default (Subtle)");
  });
  it("selects the item's own value when it has one", () => {
    const c = itemDisplayChoices({ draft: { dice: [], display: { weight: true } }, world, localize: L, format: F });
    expect(c.flavor).toBeUndefined();
    expect(c.weight.find((o) => o.selected).value).toBe("true");
  });
  it("lines offer Default (X) first", () => {
    const c = lineDisplayChoices({ entry: { show: {} }, world, localize: L, format: F });
    expect(c.lockedValue[0]).toMatchObject({ value: DEFAULT_VALUE, selected: true });
    expect(c.conditionMode[0].selected).toBe(true);
  });
});

describe("Item display defaults window", () => {
  it("shows how many items differ per option", () => {
    const v = prepareItemDisplayView({ draft: defaultItemDisplay(), counts: { "item.flavor": 2 }, localize: L, format: F });
    expect(v.itemRows.find((r) => r.path === "item.flavor").differ).toBe("2 items differ");
    expect(v.nav.map((n) => n.id)).toEqual(["item", "line", "newItem", "look", "units"]);
  });
});
