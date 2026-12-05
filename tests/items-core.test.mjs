import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { defaultItemRules, validateItemRules } from "../src/core/items/rules.mjs";
import { resolveDice } from "../src/core/items/dice.mjs";
import { applyIncreases, activeIncreasesFor, formatIncrease } from "../src/core/items/increases.mjs";
import { buildItemView } from "../src/core/items/view.mjs";

const dice = (over = {}) => ({ id: "d1", name: "Strike", label: "Lightning Damage", mode: "fixed", count: 2, faces: 6, modifier: { kind: "attribute", key: "dex" }, bonus: 0, rollMode: "advantage", ...over });
const inc = (over = {}) => ({ id: `i${Math.random()}`, target: { kind: "attribute", key: "agi" }, mode: "flat", value: 1, activation: "equipped", discovery: "revealed", ...over });
const stats = { attributes: { dex: { value: 16, mod: 3 }, str: { value: 4, mod: -1 } }, proficiencies: {} };

describe("item rules validation", () => {
  it("accepts the defaults", () => {
    expect(validateItemRules(defaultItemRules())).toEqual([]);
  });

  it("names every bad field instead of fixing it", () => {
    const rules = { ...defaultItemRules(), rarity: "homebrew", dice: [dice({ count: -1 })], uses: { max: 0, onExhaust: "disable" } }; // 0 dice is allowed (items R94)
    const errors = validateItemRules(rules);
    expect(errors).toContain("rarity: unknown rarity");
    expect(errors.some((e) => e.startsWith("dice[0].count"))).toBe(true);
    expect(errors.some((e) => e.startsWith("uses.max"))).toBe(true);
  });

  it("rejects over-long lists rather than truncating them", () => {
    const rules = { ...defaultItemRules(), increases: Array.from({ length: 41 }, (_, i) => inc({ id: `x${i}` })) };
    expect(validateItemRules(rules)).toContain("increases: at most 40 entries (has 41)");
  });

  it("rejects percent below -100 and duplicate ids", () => {
    const rules = { ...defaultItemRules(), increases: [inc({ id: "a", mode: "percent", value: -150 }), inc({ id: "a" })] };
    const errors = validateItemRules(rules);
    expect(errors).toContain("increases[0].value: percent cannot be below -100");
    expect(errors).toContain("increases[1].id: duplicate id");
  });
});

describe("dice", () => {
  it("shows the real range: minimum = count + flat (R15)", () => {
    const r = resolveDice(dice(), stats);
    expect(r).toMatchObject({ formula: "2d6 + 3", min: 5, max: 15 });
  });

  it("attribute-derived count uses the attribute, never also the fixed count (R13)", () => {
    const r = resolveDice(dice({ mode: "attribute", countFrom: "str", count: 9, modifier: { kind: "none" } }), stats);
    expect(r.count).toBe(4);
    expect(r.formula).toBe("4d6");
  });

  it("world items show a placeholder instead of guessing (R16)", () => {
    expect(resolveDice(dice(), null)).toMatchObject({ known: false, formula: "2d6 + ?", min: null });
  });

  it("range bounds are consistent for any fixed entry (property)", () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: 100 }), fc.integer({ min: 2, max: 100 }), fc.integer({ min: -20, max: 20 }), (count, faces, bonus) => {
      const r = resolveDice(dice({ count, faces, bonus, modifier: { kind: "none" } }), null);
      return r.min === count + bonus && r.max === count * faces + bonus && r.min <= r.max;
    }));
  });
});

describe("increases", () => {
  it("effective = max(0, 1 + %/100) × (base + flat)", () => {
    const r = applyIncreases(10, [inc({ value: 2 }), inc({ mode: "percent", value: 50 })]);
    expect(r.value).toBe(18);
  });

  it("does not depend on item order (property, I6)", () => {
    const arb = fc.array(fc.record({ mode: fc.constantFrom("flat", "percent"), value: fc.integer({ min: -100, max: 100 }) }), { maxLength: 8 });
    fc.assert(fc.property(fc.integer({ min: 0, max: 100 }), arb, (base, list) => {
      const entries = list.map((e, i) => inc({ id: `${i}`, ...e }));
      const a = applyIncreases(base, entries).value;
      const b = applyIncreases(base, [...entries].reverse()).value;
      return Math.abs(a - b) < 1e-9;
    }));
  });

  it("hidden and GM-only bonuses do not count until revealed (R33)", () => {
    expect(applyIncreases(10, [inc({ value: 5, discovery: "hidden" }), inc({ value: 5, discovery: "gmOnly" })]).value).toBe(10);
  });

  it("equipped-only bonuses need the item equipped; nothing counts at quantity 0", () => {
    const rules = { increases: [inc({ activation: "equipped" }), inc({ activation: "passive" })] };
    expect(activeIncreasesFor("attribute:agi", [{ rules, equipped: false, quantity: 1 }])).toHaveLength(1);
    expect(activeIncreasesFor("attribute:agi", [{ rules, equipped: true, quantity: 0 }])).toHaveLength(0);
  });

  it("formats signs and percents", () => {
    expect(formatIncrease(inc({ value: -2 }))).toBe("−2");
    expect(formatIncrease(inc({ mode: "percent", value: 10 }))).toBe("+10%");
  });
});

describe("item view (what each viewer sees)", () => {
  const rules = {
    ...defaultItemRules(),
    rarity: "legendary",
    dice: [dice()],
    increases: [inc({ id: "a" }), inc({ id: "b", discovery: "locked" }), inc({ id: "c", discovery: "hidden", value: 3 }), inc({ id: "d", discovery: "gmOnly", value: -1 })],
    effects: [{ id: "e", text: "Rise from 0 HP", discovery: "revealed" }],
    requirement: { level: 14 }
  };

  it("players never get GM-only lines, and hidden lines carry no label or value", () => {
    const view = buildItemView({ rules, isGM: false, stats, actorLevel: 9 });
    expect(view.lines.map((l) => l.kind)).toEqual(["stat", "lock", "hidden", "star"]);
    const hidden = view.lines[2];
    expect(hidden).toMatchObject({ value: "", text: "", condition: null });
    expect(JSON.stringify(view)).not.toContain("−1");
  });

  it("dice follow their Discovery too: hidden/GM-only never reach players, locked shows ? (owner audit 2026-11-14)", () => {
    const r = { ...rules, dice: [dice({ id: "m" }), dice({ id: "l", discovery: "locked" }), dice({ id: "h", discovery: "hidden" }), dice({ id: "g", discovery: "gmOnly" })] };
    const player = buildItemView({ rules: r, isGM: false, stats, actorLevel: 9 });
    expect(player.extraDice).toHaveLength(1);
    expect(player.extraDice[0]).toMatchObject({ formula: "?", range: null, tag: "locked" });
    const gm = buildItemView({ rules: r, isGM: true, stats, actorLevel: 9 });
    expect(gm.extraDice.map((d) => d.tag)).toEqual(["locked", "hidden", "gmOnly"]);
  });

  it("the GM sees everything, tagged", () => {
    const view = buildItemView({ rules, isGM: true, stats, actorLevel: 9 });
    expect(view.lines.map((l) => l.tag)).toEqual([null, "locked", "hidden", "gmOnly", null]);
  });

  it("requirement shows the actor's level; unknown level counts as unmet (R6)", () => {
    expect(buildItemView({ rules, isGM: false, stats, actorLevel: 9 }).requirement).toEqual({ level: 14, actorLevel: 9, met: false });
    expect(buildItemView({ rules, isGM: false, stats: null, actorLevel: null }).requirement.met).toBe(false);
  });

  it("main line is the first dice entry with its real range", () => {
    expect(buildItemView({ rules, isGM: false, stats }).main).toMatchObject({ formula: "2d6 + 3", range: "5–15" });
  });

  it("range display is an option: world setting, overridable per dice entry", () => {
    const withRange = (range, showRanges) =>
      buildItemView({ rules: { ...rules, dice: [dice({ range })] }, isGM: false, stats, showRanges }).main.range;
    expect(withRange(undefined, false)).toBeNull();
    expect(withRange("default", true)).toBe("5–15");
    expect(withRange("show", false)).toBe("5–15");
    expect(withRange("hide", true)).toBeNull();
    expect(validateItemRules({ ...rules, dice: [dice({ range: "sometimes" })] })).toContain("dice[0].range: default, show or hide");
  });
});

describe("From attribute reads the attribute's dice (owner 2026-12-05)", () => {
  it("a Buxa attribute with 25 points, 1 die and +1 rolls 1d20 + 1, not 25d20 + 7", () => {
    const st = { attributes: { cha: { value: 25, mod: 1, dice: 1, label: "Charisma" } }, proficiencies: {} };
    const r = resolveDice(dice({ mode: "attribute", countFrom: "cha", faces: 20, modifier: { kind: "attribute", key: "cha" }, rollMode: "normal" }), st);
    expect(r.formula).toBe("1d20 + 1");
  });
});
