import { describe, it, expect } from "vitest";
import { attackSummary, shortRows } from "../src/core/attacks/summary.mjs";
import { newAttack, newResult } from "../src/core/attacks/attacks.mjs";
import { defaultCombatDefaults } from "../src/core/attacks/defaults.mjs";
import { prepareItemSheetContext } from "../src/ui/sheets/item-sheet-context.mjs";
import { ITEM_RULES_VERSION, defaultItemRules } from "../src/core/items/rules.mjs";
import { buildTooltipContext } from "../src/ui/sheets/item-tooltip-context.mjs";
import { readFileSync } from "node:fs";

const en = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));

const L = (k) => k.split(".").reduce((o, x) => o?.[x], en) ?? k;
const F = (k, d) => L(k).replace(/\{(\w+)\}/g, (_, x) => d[x]);
const dice = (id, count, faces, label, modifier = { kind: "none" }) => ({ id, label, mode: "fixed", count, faces, modifier, bonus: 0, purpose: "damage" });
const o = (extra = {}) => ({ defaults: defaultCombatDefaults(), L, F, stats: null, short: (m) => m.key.toUpperCase().slice(0, 3),
  resource: (id) => (id === "mp" ? { label: "MP", color: "#3b6fd1" } : null), damageNames: {}, effectName: (u) => (u === "fx.burn" ? "Burn" : null), ...extra });

function sword() {
  const a = newAttack("normal", "Normal attack", "r1");
  a.test.modifier = { kind: "attribute", key: "str" };
  a.test.counter.modifier = { kind: "attribute", key: "agi" };
  a.results = [
    newResult("r1", "range", { from: 1, to: 15, name: "Sweep", dice: [dice("d1", 2, 2, "slashing")] }),
    newResult("r2", "range", { from: 16, to: null, name: "Strong", dice: [dice("d2", 1, 10, "slashing")] })
  ];
  return a;
}

describe("attack summary (board 112)", () => {
  it("says the test in short and in words, and each range as when → what with the type in its colour", () => {
    const s = attackSummary(sword(), o());
    expect(s.test).toBe("STR vs AGI");
    expect(s.testLong).toBe("1d20 + STR vs their 1d20 + AGI");
    expect(s.rows[0]).toMatchObject({ when: "1–15 Sweep", muted: false });
    expect(s.rows[0].what.map((w) => w.text)).toEqual(["2d2", "slashing"]);
    expect(s.rows[0].what[1].color).toBe("#e08a7a");
    expect(s.rows[1].when).toBe("16+ Strong");
  });
  it("adds the module defaults muted (Natural 20 / Natural 1), and Dodged only when the world halves it", () => {
    const s = attackSummary(sword(), o());
    expect(s.rows.filter((r) => r.muted).map((r) => `${r.when}: ${r.what[0].text}`)).toEqual(["Natural 20: max damage", "Natural 1: roleplay"]);
    const half = attackSummary(sword(), o({ defaults: { ...defaultCombatDefaults(), dodged: "half" } }));
    expect(half.rows.at(-1)).toMatchObject({ when: "Dodged", muted: true });
    expect(shortRows(half)).toHaveLength(2);
  });
  it("a CD test, a cost in its resource colour, effects and a steal", () => {
    const a = newAttack("flame", "Flame attack", "h");
    Object.assign(a.test, { against: "cd", cd: { op: "atLeast", value: 12, max: null }, modifier: { kind: "attribute", key: "int" }, critAt: 19 });
    a.costs = [{ resource: "mp", amount: 5, when: "use" }];
    a.results[0].dice = [dice("d", 2, 6, "fire")];
    a.results[0].attached = [{ id: "a1", uuid: "fx.burn", target: "target" }];
    a.results[0].steal = { amount: "damage", resource: "mp" };
    const s = attackSummary(a, o());
    expect(s.test).toBe("INT vs 12+");
    expect(s.costs).toEqual([{ text: "5 MP", color: "#3b6fd1", when: "use", whenText: "on use" }]);
    expect(s.rows[0].what.map((w) => w.text)).toEqual(["2d6", "fire", "Burn", "steals MP equal to the damage"]);
    expect(s.rows.find((r) => r.muted).when).toBe("Natural 19");
  });
  it("an attack with no test has no test text and no default rows", () => {
    const a = newAttack("p", "Drink", "h");
    a.test = null;
    const s = attackSummary(a, o());
    expect(s.test).toBe("");
    expect(s.rows).toHaveLength(1);
  });
  it("the hover preview carries the attacks and is not empty with only attacks", () => {
    const s = attackSummary(sword(), o());
    const tip = buildTooltipContext({ name: "Iron Sword", attacks: [{ ...s, short: shortRows(s) }], view: {} }, { localize: L, format: F });
    expect(tip.attacks[0].short).toHaveLength(2);
    expect(tip.empty).toBe(false);
  });
  it("the item sheet shows attacks only in Combat mode, and hides the item's own dice then", () => {
    const rules = { ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION, combat: { attacks: [newAttack("n", "Normal", "r1")] } };
    rules.combat.attacks[0].test.modifier = { kind: "attribute", key: "str" };
    const base = { item: { name: "x", flagRules: rules, actor: null }, isGM: false, localize: L, format: F, targetLabel: () => "", attributeLabel: (k) => ({ str: "Strength" }[k]) };
    expect(prepareItemSheetContext(base).attacks).toEqual([]);
    const s = prepareItemSheetContext({ ...base, combat: { ...defaultCombatDefaults(), mode: "combat" } });
    expect(s.attacks[0].test).toBe("STR vs 1d20");
    expect(s.rolls).toEqual([]);
  });
});
