import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import fc from "fast-check";
import { getPath, setPath, unsetPath, coerce, errorsByPath } from "../src/core/forms.mjs";
import { newDice, newIncrease, newEffect, removeEntry } from "../src/core/items/rows.mjs";
import { defaultItemRules, validateItemRules } from "../src/core/items/rules.mjs";
import { prepareItemConfigContext, prepareItemConfigView, previewSheetContext } from "../src/ui/apps/item-config-context.mjs";
import { SAMPLES, sampleRules } from "../src/services/dev-samples.mjs";

const en = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
const localize = (key) => key.split(".").reduce((o, k) => o?.[k], en) ?? key;
const attributes = [{ key: "str", label: "Strength" }, { key: "dex", label: "Dexterity" }];

describe("form helpers", () => {
  it("setPath copies containers and never mutates the original (property)", () => {
    fc.assert(fc.property(fc.integer(), (v) => {
      const original = { dice: [{ count: 1 }, { count: 2 }] };
      const frozen = JSON.stringify(original);
      const next = setPath(original, "dice.1.count", v);
      return JSON.stringify(original) === frozen && getPath(next, "dice.1.count") === v && next.dice[0] === original.dice[0];
    }));
  });

  it("creates missing containers as lists for numeric keys", () => {
    expect(setPath({}, "a.0.b", 1)).toEqual({ a: [{ b: 1 }] });
  });

  it("unsetPath removes one key", () => {
    expect(unsetPath({ display: { tint: "strong", flavor: false } }, "display.tint")).toEqual({ display: { flavor: false } });
  });

  it("coerce keeps bad numbers as text so validation can name the field", () => {
    expect(coerce("12", "int")).toBe(12);
    expect(coerce("1.5", "int")).toBe("1.5");
    expect(coerce("", "int")).toBe("");
    expect(coerce("2.5", "number")).toBe(2.5);
    expect(coerce("on", "bool")).toBe(true);
    const rules = { ...defaultItemRules(), dice: [{ ...newDice("d1"), count: coerce("abc", "int") }] };
    expect(validateItemRules(rules).some((e) => e.startsWith("dice[0].count"))).toBe(true);
  });

  it("maps validator fields to form paths", () => {
    expect(errorsByPath(["dice[0].count: 1 to 100", "rarity: unknown rarity"])).toEqual({ "dice.0.count": "1 to 100", rarity: "unknown rarity" });
  });
});

describe("new rows", () => {
  it("every new row is valid as created", () => {
    const rules = { ...defaultItemRules(), dice: [newDice("a")], increases: [newIncrease("b", "str")], effects: [newEffect("c")] };
    expect(validateItemRules(rules)).toEqual([]);
  });

  it("removing the main dice resets the main-dice choice", () => {
    const rules = { ...defaultItemRules(), dice: [newDice("a"), newDice("b")], display: { mainDice: "b" } };
    const next = removeEntry(rules, "dice", "b");
    expect(next.dice.map((d) => d.id)).toEqual(["a"]);
    expect(next.display.mainDice).toBe("first");
    expect(validateItemRules(next)).toEqual([]);
  });
});

describe("configuration context", () => {
  const ctx = (draft, errors = {}, dirty = false) => prepareItemConfigContext({ draft, name: "Thing", attributes, errors, dirty, localize });

  it("marks the selected rarity and shows all 12", () => {
    const c = ctx(sampleRules(SAMPLES[4]));
    expect(c.rarities).toHaveLength(12);
    expect(c.rarities.find((r) => r.selected).value).toBe("epic");
  });

  it("puts each error on its field and flags the group", () => {
    const c = ctx(sampleRules(SAMPLES[4]), errorsByPath(["dice[0].count: 1 to 100", "display.tint: subtle, normal, strong"]));
    expect(c.dice[0].err.count).toBe("1 to 100");
    expect(c.groupErrors).toMatchObject({ function: true, visuals: true, overview: false, access: false });
    expect(c.statusText).toBe("Problems to fix (2)");
  });

  it("shows line options only where they apply", () => {
    const c = ctx(sampleRules(SAMPLES[4]));
    const locked = c.accessLines.find((l) => l.showLocked);
    const hidden = c.accessLines.find((l) => l.showHidden);
    expect(locked.showHidden).toBe(false);
    expect(hidden.showLocked).toBe(false);
    expect(c.accessLines.at(-1).label.startsWith("★")).toBe(true);
  });

  it("custom condition text round-trips", () => {
    const rules = sampleRules(SAMPLES[4]);
    rules.increases[1] = { ...rules.increases[1], show: { condition: "in your pack" } };
    const line = ctx(rules).bonuses[1].line;
    expect(line.isCustomCondition).toBe(true);
    expect(line.conditionText).toBe("in your pack");
  });

  it("status reports unsaved changes", () => {
    expect(ctx(defaultItemRules(), {}, true).statusText).toBe("Unsaved changes");
    expect(ctx(defaultItemRules()).statusText).toBe("All changes saved");
  });
});

describe("dashboard view", () => {
  const allAttributes = [["str", "Strength"], ["dex", "Dexterity"], ["con", "Constitution"], ["int", "Intelligence"], ["wis", "Wisdom"], ["cha", "Charisma"]].map(([key, label]) => ({ key, label }));
  const view = (draft, errors = {}) => prepareItemConfigView({ img: "x", draft, name: "Gauntlet", attributes: allAttributes, errors, localize });

  it("summarises each dice in plain words and marks the main line", () => {
    const v = view(sampleRules(SAMPLES[4]));
    expect(v.dice[0].summary).toBe("2d6 + Dexterity · rolled with advantage");
    expect(v.dice[0].isMain).toBe(true);
  });

  it("names the first problem in plain words for the footer", () => {
    const v = view(sampleRules(SAMPLES[4]), errorsByPath(["dice[0].faces: 2 to 1000"]));
    expect(v.firstProblem).toBe("Faces in Lightning Damage");
  });

  it("previews exactly what players see for each line", () => {
    const rules = sampleRules(SAMPLES[4]);
    rules.increases[2] = { ...rules.increases[2], show: { lockedValue: "mask" } };
    rules.increases[3] = { ...rules.increases[3], show: { placeholder: "Unidentified" } };
    const v = view(rules);
    expect(v.accessLines[0].preview).toBe("◇ +1 Dexterity Modifier");
    expect(v.accessLines[2].preview).toBe("◇ ? Constitution Score");
    expect(v.accessLines[3].preview).toBe("◇ Unidentified");
  });

  it("shows counts and the secret badge", () => {
    const v = view(sampleRules(SAMPLES[4]));
    expect(v.badges.function).toBe("6");
    expect(v.badges.access).toBe("1 secret");
  });
});

describe("live preview", () => {
  const base = { img: "x", typeName: "Loot", weight: 1, usageFlag: undefined, actor: { abilities: { dex: { value: 16, mod: 3 } }, level: 9 } };
  const fmt = (key, data) => localize(key).replace(/\{(\w+)\}/g, (_, k) => data[k]);
  const preview = (draft, lastValid, viewer = "player") =>
    previewSheetContext({ draft, lastValid, name: "Draft Name", item: base, viewer, framedArt: false, showRanges: true, localize, format: fmt, targetLabel: (t) => t.key });

  it("shows the unsaved draft, including the edited name", () => {
    const draft = { ...sampleRules(SAMPLES[5]) };
    const p = preview(draft, null);
    expect(p.stale).toBe(false);
    expect(p.sheet.name).toBe("Draft Name");
    expect(p.sheet.view.rarity).toBe("legendary");
  });

  it("falls back to the last valid version while the draft has problems", () => {
    const valid = sampleRules(SAMPLES[4]);
    const broken = { ...valid, rarity: "nope" };
    const p = preview(broken, valid);
    expect(p.stale).toBe(true);
    expect(p.sheet.view.rarity).toBe("epic");
  });

  it("player view hides GM-only lines; GM view shows them tagged", () => {
    const crown = sampleRules(SAMPLES[5]);
    expect(preview(crown, null, "player").sheet.lines.some((l) => l.tag === "gmOnly")).toBe(false);
    expect(preview(crown, null, "gm").sheet.lines.some((l) => l.tag === "gmOnly")).toBe(true);
  });
});
