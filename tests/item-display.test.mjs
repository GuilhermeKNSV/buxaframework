import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { prepareItemSheetContext } from "../src/ui/sheets/item-sheet-context.mjs";
import { SAMPLES, sampleRules } from "../src/services/dev-samples.mjs";
import { validateItemRules, defaultItemRules } from "../src/core/items/rules.mjs";
import { defaultItemDisplay } from "../src/core/items/display-defaults.mjs";

const en = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const format = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
const gauntlet = () => sampleRules(SAMPLES[4]);
const ctx = (rules, { isGM = false, level = 9, defaults = undefined, gmTags = true } = {}) => prepareItemSheetContext({
  item: { name: "G", img: "x", typeName: "Loot", weight: 1.5, flagRules: rules, actor: { abilities: { dex: { value: 16, mod: 3 } }, level } },
  isGM, defaults, gmTags, framedArt: false, localize, format, targetLabel: (t) => t.key
});
const withDisplay = (display) => ({ ...gauntlet(), display });
const withLine = (index, show) => {
  const r = gauntlet();
  r.increases = r.increases.map((inc, i) => (i === index ? { ...inc, show } : inc));
  return r;
};

describe("per-item display options (R60)", () => {
  it("defaults keep today's look", () => {
    const c = ctx(gauntlet());
    expect(c.kindText).toBe("Epic Gauntlet");
    expect(c.meta).toBe("1.5 lb");
    expect(c.flavor).not.toBe("");
    expect(c.tintClass).toBe("bxf-card--tint-normal");
  });

  it("each item option changes only its own part", () => {
    expect(ctx(withDisplay({ rarityInSubtitle: false })).kindText).toBe("Gauntlet");
    expect(ctx(withDisplay({ flavor: false })).flavor).toBe("");
    expect(ctx(withDisplay({ weight: false })).meta).toBe("");
    // Weight unit is world-only now (ADR 0015): an item's own weightUnit is ignored, the world's is used.
    expect(ctx(withDisplay({ weightUnit: "kg" })).meta).toBe("1.5 lb");
    expect(ctx(gauntlet(), { defaults: { ...defaultItemDisplay(), weightUnit: "kg" } }).meta).toBe("1.5 kg");
    expect(ctx(withDisplay({ tint: "strong" })).tintClass).toBe("bxf-card--tint-strong");
  });

  it("requirement can hide the actor's level", () => {
    const r = { ...gauntlet(), requirement: { level: 14 }, display: { actorLevelOnRequirement: false } };
    expect(ctx(r).requirementText).toBe("Requires Level 14");
  });

  it("roll note: full sentence, short tag, or hidden", () => {
    expect(ctx(gauntlet()).mainNote).toContain("Rolled with advantage");
    const tag = ctx(withDisplay({ rollNote: "tag" }));
    expect(tag.mainNote).not.toContain("advantage");
    expect(tag.rollTag).toBe("ADV");
    const hidden = ctx(withDisplay({ rollNote: "hide" }));
    expect(hidden.rollTag).toBe("");
    expect(hidden.mainNote).not.toContain("advantage");
  });

  it("main dice line can be none or a chosen entry", () => {
    expect(ctx(withDisplay({ mainDice: "none" })).view.main).toBeNull();
    const two = { ...gauntlet(), dice: [...gauntlet().dice, { ...gauntlet().dice[0], id: "d2", label: "Thunder Damage" }], display: { mainDice: "d2" } };
    expect(ctx(two).view.main.label).toBe("Thunder Damage");
    expect(validateItemRules({ ...gauntlet(), display: { mainDice: "missing" } })).toContain("display.mainDice: first, none, or one of this item's dice");
  });

  it("GM tags are each GM's own choice (client setting, ADR 0015)", () => {
    expect(ctx(gauntlet(), { isGM: true, gmTags: false }).lines.every((l) => !l.tagText || l.kind === "lock")).toBe(true);
  });

  it("rejects unknown options and bad values", () => {
    const errors = validateItemRules({ ...gauntlet(), display: { tint: "neon", sparkle: true } });
    expect(errors).toContain("display.tint: subtle, normal, strong");
    expect(errors).toContain("display.sparkle: unknown option");
  });
});

describe("per-line options for secrets (R61)", () => {
  // gauntlet increases: [0] revealed, [1] passive percent, [2] locked, [3] hidden
  it("locked value can be masked for players, never for the GM", () => {
    const r = withLine(2, { lockedValue: "mask" });
    expect(ctx(r).lines[2].value).toBe("?");
    expect(ctx(r, { isGM: true }).lines[2].value).toBe("+2");
  });

  it("hidden lines: placeholder (default), custom wording, or invisible", () => {
    expect(ctx(gauntlet()).lines[3].text).toBe("Unknown property");
    expect(ctx(withLine(3, { placeholder: "Unidentified" })).lines[3].text).toBe("Unidentified");
    const invisible = ctx(withLine(3, { hiddenStyle: "invisible" }));
    expect(invisible.lines.some((l) => l.kind === "hidden")).toBe(false);
  });

  it("condition text: automatic, hidden, or custom", () => {
    expect(ctx(gauntlet()).lines[1].condition).toBe("while carried");
    expect(ctx(withLine(1, { condition: "hide" })).lines[1].condition).toBe("");
    expect(ctx(withLine(1, { condition: "in your pack" })).lines[1].condition).toBe("in your pack");
  });
});

describe("board 69: small items", () => {
  it("Use shows only when using does something; the type is said once; when used reads as a line", async () => {
    const { doesSomethingOnUse } = await import("../src/ui/sheets/item-sheet-context.mjs");
    const base = defaultItemRules();
    expect(doesSomethingOnUse(base)).toBe(false);
    expect(doesSomethingOnUse({ ...base, increases: [{}] })).toBe(false);
    expect(doesSomethingOnUse({ ...base, onUse: [{ id: "u", resource: "hp", amount: "2d4" }] })).toBe(true);
    expect(doesSomethingOnUse({ ...base, attached: [{ when: "equipped" }] })).toBe(false);
    expect(doesSomethingOnUse({ ...base, attached: [{ when: "use" }] })).toBe(true);
    expect(doesSomethingOnUse({ ...base, kind: "magic" })).toBe(true);
  });
});
