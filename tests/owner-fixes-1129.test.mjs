import { describe, it, expect } from "vitest";
import { costParts, priceCosts, validateRollPlan } from "../src/core/items/roll-plan.mjs";
import { defaultItemRules, validateItemRules, ITEM_RULES_VERSION } from "../src/core/items/rules.mjs";
import { newDice } from "../src/core/items/rows.mjs";
import { checkNeeds, stackRowErrors } from "../src/core/items/stack-rows.mjs";
import { diceEdit } from "../src/ui/apps/dice-edit.mjs";
import { evolutionErrors, newEvolution } from "../src/core/items/evolutions.mjs";


const L = (k) => k.split(".").at(-1);
describe("costs (owner 2026-11-29)", () => {
  const roll = (cost) => ({ cost });
  // The live path (item-use): costParts then priceCosts, added up per resource.
  const useCosts = (rules, chosen, have = { value: 10, max: 20 }) => priceCosts(costParts(rules, chosen), { have: () => have, rollTotal: () => 4 });
  it("the item's own cost is paid on every use, each roll adds its own", async () => {
    const rules = { useCost: { resource: "mp", amount: 5 } };
    expect(await useCosts(rules, [])).toEqual([{ resource: "mp", amount: 5 }]);
    expect(await useCosts(rules, [roll({ resource: "mp", amount: 2 }), roll({ resource: "sta", amount: 3 })])).toEqual([{ resource: "mp", amount: 7 }, { resource: "sta", amount: 3 }]);
  });
  it("a roll that replaces the cost is paid instead of the item's", async () => {
    const rules = { useCost: { resource: "mp", amount: 5 } };
    expect(await useCosts(rules, [roll({ resource: "sta", amount: 10, mode: "replace" })])).toEqual([{ resource: "sta", amount: 10 }]);
  });
  it("half, percent and roll costs add up as numbers", async () => {
    // half of 10 → 5, 25% of max 20 → 5, the roll → 4.
    const rules = { useCost: { resource: "mp", kind: "half" } };
    expect(await useCosts(rules, [roll({ resource: "mp", kind: "max", amount: 25 }), roll({ resource: "mp", kind: "roll", roll: "1d6" })])).toEqual([{ resource: "mp", amount: 14 }]);
  });
  it("checks the modes and the use cost", () => {
    const errs = [];
    validateRollPlan({ useCost: { resource: "", amount: 3 }, dice: [{ cost: { resource: "mp", amount: 1, mode: "twice" } }] }, (f, m) => errs.push(`${f}: ${m}`));
    expect(errs).toEqual(["dice[0].cost.mode: add or replace", "useCost.resource: pick a resource"]);
  });
});

describe("dice purpose", () => {
  const rules = (dice) => ({ ...defaultItemRules(), dice, schemaVersion: ITEM_RULES_VERSION });
  it("new dice are damage; a test is valid; unknown purposes are not", () => {
    expect(newDice("a").purpose).toBe("damage");
    expect(validateItemRules(rules([{ ...newDice("a"), purpose: "check" }]))).toEqual([]);
    expect(validateItemRules(rules([{ ...newDice("a"), purpose: "x" }])).join()).toContain("dice[0].purpose");
  });
  it("the name follows the purpose unless the GM renamed it", () => {
    const label = (p) => ({ damage: "Damage", check: "Test" })[p] ?? p;
    const d = { dice: [{ ...newDice("a") }] };
    expect(diceEdit(d, "dice.0.purpose", "check", { label }).dice[0]).toMatchObject({ purpose: "check", label: "Test" });
    const named = { dice: [{ ...newDice("a"), label: "Fire" }] };
    expect(diceEdit(named, "dice.0.purpose", "check", { label }).dice[0].label).toBe("Fire");
  });
  it("an edit aimed at a removed row does not bring it back", () => {
    const d = { dice: [] };
    expect(diceEdit(d, "dice.0.style.label", "Hit", { label: L })).toBe(d);
  });
  it("picking no use cost removes it", () => {
    expect(diceEdit({ useCost: { resource: "mp", amount: 2 } }, "useCost.resource", "", { label: L })).toEqual({});
    expect(diceEdit({}, "useCost.resource", "mp", { label: L })).toEqual({ useCost: { resource: "mp", amount: 1 } });
  });
});

describe("show only stacks", () => {
  it("a show-only need is never checked", () => {
    const rows = [{ id: "a", kind: "need", who: "user", uuid: "u", cmp: "min", n: 3, ifNot: "block", showOnly: true }];
    expect(checkNeeds(rows, () => 0)).toEqual({ ok: true, until: 1 });
    expect(stackRowErrors([{ ...rows[0], showOnly: "yes" }])).toContain("stacks[0].showOnly: on or off");
  });
});

describe("quest lines keep an old reward but never check it (owner 2026-12-05)", () => {
  it("an old empty 'turns into' is no longer a problem", () => {
    const evo = { ...newEvolution("e1"), name: "E", reward: { becomes: "" } };
    expect(evolutionErrors([evo])).toEqual([]);
  });
});

describe("preview with an unfinished evolution", () => {
  it("leaves that evolution out instead of freezing the preview", async () => {
    const { previewSheetContext } = await import("../src/ui/apps/item-config-context.mjs");
    const draft = { ...defaultItemRules(), dice: [{ ...newDice("d1") }], evolutions: [{ ...newEvolution("e1"), name: "Perfect", quests: [{ id: "q", name: "", text: "", img: "", rarity: "common", look: {}, type: "counter", need: 10, start: 0, optional: false }] }] };
    const out = previewSheetContext({ draft, lastValid: null, name: "Spin", item: { img: "", typeName: "Feat", native: null, weight: null, usageFlag: null, actor: null }, viewer: "player", localize: (k) => k, format: (k) => k, targetLabel: () => "" });
    expect(out.stale).toBe(false);
  });
});
