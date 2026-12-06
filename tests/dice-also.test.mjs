import { describe, it, expect } from "vitest";
import { resolveDice, partsOf } from "../src/core/items/dice.mjs";
import { flatText, rollText } from "../src/core/items/roll-plan.mjs";
import { validateItemRules, defaultItemRules } from "../src/core/items/rules.mjs";
import { buildItemView } from "../src/core/items/view.mjs";
import { coerce } from "../src/core/forms.mjs";

const stats = { attributes: { str: { value: 16, mod: 3, label: "Strength" } }, proficiencies: { swords: { mod: 2, label: "Swords" } } };
const row = (extra = {}) => ({ id: "d1", name: "", label: "Slashing", mode: "fixed", count: 1, faces: 4, modifier: { kind: "attribute", key: "str" }, bonus: 0, rollMode: "normal", ...extra });

describe("dice Also add (board 109 A)", () => {
  it("adds the proficiency on top of the modifier: 1d4 + 5", () => {
    const r = resolveDice(row({ also: { kind: "proficiency", key: "swords" } }), stats);
    expect(r.flat).toBe(5);
    expect(r.formula).toBe("1d4 + 5");
    expect(r.parts).toEqual([{ kind: "attribute", key: "str", value: 3, label: "Strength" }, { kind: "proficiency", key: "swords", value: 2, label: "Swords" }]);
  });

  it("no also or none: unchanged", () => {
    expect(resolveDice(row(), stats).flat).toBe(3);
    expect(resolveDice(row({ also: { kind: "none" } }), stats).flat).toBe(3);
    expect(partsOf(row({ also: { kind: "none" } }), stats)).toHaveLength(1);
  });

  it("an owner without that proficiency adds 0; no owner stays unresolved", () => {
    expect(resolveDice(row({ also: { kind: "proficiency", key: "gone" } }), stats).flat).toBe(3);
    const r = resolveDice(row({ also: { kind: "proficiency", key: "swords" } }), null, { modifierName: "Strength + Swords" });
    expect(r.known).toBe(false);
    expect(r.formula).toBe("1d4 + Strength + Swords");
  });

  it("the roll names each added number once there are two", () => {
    const e = row({ also: { kind: "proficiency", key: "swords" }, bonus: 1 });
    const r = resolveDice(e, stats);
    expect(flatText(r)).toBe("+3[Strength]+2[Swords]+1");
    expect(rollText({ ...e, label: "" }, r)).toBe("1d4+3[Strength]+2[Swords]+1");
    expect(flatText(resolveDice(row(), stats))).toBe("+3");
  });

  it("works on Range and Fixed rows too", () => {
    expect(resolveDice({ ...row({ also: { kind: "proficiency", key: "swords" } }), kind: "range", min: 1, max: 6 }, stats).min).toBe(6);
    expect(resolveDice({ ...row({ also: { kind: "proficiency", key: "swords" } }), kind: "fixed", amount: 10 }, stats).flat).toBe(15);
  });

  it("validation: none or a picked proficiency", () => {
    const rules = (also) => ({ ...defaultItemRules(), dice: [row({ also })] });
    expect(validateItemRules(rules({ kind: "proficiency", key: "swords" }))).toEqual([]);
    expect(validateItemRules(rules({ kind: "none" }))).toEqual([]);
    expect(validateItemRules(rules({ kind: "proficiency" })).some((p) => p.includes("also"))).toBe(true);
    expect(validateItemRules(rules({ kind: "attribute", key: "str" })).some((p) => p.includes("also"))).toBe(true);
  });

  it("the card says where each number comes from; the Also add box writes a whole reference", () => {
    const v = buildItemView({ rules: { ...defaultItemRules(), dice: [row({ also: { kind: "proficiency", key: "swords" } })] }, isGM: true, stats, targetLabel: (t) => ({ str: "Strength", swords: "Swords" })[t.key] });
    expect(v.main.sources).toBe("Strength +3 · Swords +2");
    const none = buildItemView({ rules: { ...defaultItemRules(), dice: [row({ also: { kind: "proficiency", key: "swords" } })] }, isGM: true, stats: null, targetLabel: (t) => t.key });
    expect(none.main.unresolved).toMatchObject({ kind: "attribute", key: "str", also: { kind: "proficiency", key: "swords" } });
    expect(coerce("swords", "proficiencyRef")).toEqual({ kind: "proficiency", key: "swords" });
    expect(coerce("", "proficiencyRef")).toEqual({ kind: "none" });
  });
});

describe("dice row look follows its discovery (R89)", () => {
  it("a locked row shows players no colour and no after-reveal label; the GM sees it", () => {
    const style = { label: "Slash", color: "item", reveal: { label: "Storm Slash" } };
    const rules = { ...defaultItemRules(), dice: [row({ discovery: "locked", style })] };
    const player = buildItemView({ rules, isGM: false, stats, targetLabel: (t) => t.key });
    expect(player.main.color).toBeNull();
    expect(player.main.label).toBe("Slash");
    const gm = buildItemView({ rules, isGM: true, stats, targetLabel: (t) => t.key });
    expect(gm.main).toMatchObject({ color: "var(--c)", label: "Storm Slash" });
  });
});
