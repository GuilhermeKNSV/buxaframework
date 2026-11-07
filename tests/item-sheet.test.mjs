import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { prepareItemSheetContext } from "../src/ui/sheets/item-sheet-context.mjs";
import { SAMPLES, sampleRules } from "../src/services/dev-samples.mjs";
import { validateItemRules } from "../src/core/items/rules.mjs";
import { RARITIES } from "../src/core/rarity.mjs";

const en = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
const ctx = (flagRules, over = {}) => prepareItemSheetContext({
  item: { name: "Thing", img: "x.webp", typeName: "Loot", weight: 1.5, flagRules, actor: null, ...over.item },
  isGM: over.isGM ?? false, framedArt: false, localize, format, targetLabel: (t) => t.key
});

describe("sample items", () => {
  it("one valid sample per rarity", () => {
    expect(SAMPLES.map((s) => s.rarity)).toEqual([...RARITIES]);
    for (const s of SAMPLES) expect(validateItemRules(sampleRules(s)), s.name).toEqual([]);
  });
});

describe("item sheet context", () => {
  it("an item without Buxa rules shows as Common with no warning", () => {
    const c = ctx(undefined);
    expect(c.view.rarity).toBe("common");
    expect(c.kindText).toBe("Common Loot");
    expect(c.warning).toBe("");
  });

  it("legacy (unversioned) data is ignored, never misread", () => {
    const c = ctx({ rarity: "special", increases: "legacy" });
    expect(c.view.rarity).toBe("common");
  });

  it("damaged rules warn the GM only and fall back to no rules", () => {
    const bad = { ...sampleRules(SAMPLES[4]), rarity: "nope" };
    expect(ctx(bad, { isGM: true }).warning).toMatch(/1 problem/);
    expect(ctx(bad, { isGM: false }).warning).toBe("");
  });

  it("sets rarity colors as CSS variables for first paint; secret uses its edge color", () => {
    const epic = ctx(sampleRules(SAMPLES[4]));
    expect(epic.rarityColor).toBe("var(--bxf-rarity-epic)");
    expect(epic.nameColor).toBe("var(--bxf-rarity-epic-name)");
    expect(ctx(sampleRules(SAMPLES[9])).rarityColor).toBe("var(--bxf-rarity-secret-edge)");
  });

  it("players see a placeholder for hidden lines and never GM-only text", () => {
    const crown = sampleRules(SAMPLES[5]);
    const player = ctx(crown);
    expect(player.lines.map((l) => l.tagText)).not.toContain("GM only");
    const vial = ctx(sampleRules(SAMPLES[9]));
    expect(vial.lines.filter((l) => l.kind === "hidden").every((l) => l.text === "Unknown property" && l.value === "")).toBe(true);
    expect(ctx(crown, { isGM: true }).lines.some((l) => l.tagText === "GM only")).toBe(true);
  });

  it("writes the requirement with the actor's level when unmet", () => {
    const c = ctx(sampleRules(SAMPLES[5]), { item: { actor: { abilities: {}, level: 9 } } });
    expect(c.requirementText).toBe("Requires Level 14 · you are 9");
  });

  it("main line note shows advantage and the real range", () => {
    const c = ctx(sampleRules(SAMPLES[4]), { item: { actor: { abilities: { dex: { value: 16, mod: 3 } }, level: 9 } } });
    expect(c.mainNote).toBe("Rolled with advantage · Range 5–15");
  });
});
