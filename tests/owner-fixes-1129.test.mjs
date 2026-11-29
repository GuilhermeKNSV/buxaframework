import { describe, it, expect } from "vitest";
import { useCosts, validateRollPlan } from "../src/core/items/roll-plan.mjs";
import { defaultItemRules, validateItemRules, ITEM_RULES_VERSION } from "../src/core/items/rules.mjs";
import { newDice } from "../src/core/items/rows.mjs";
import { checkNeeds, stackRowErrors } from "../src/core/items/stack-rows.mjs";
import { diceEdit } from "../src/ui/apps/dice-edit.mjs";
import { rewardDraft, rewardBack } from "../src/ui/apps/evolution-config.mjs";
import { previewSource, rewardCardEdit, rewardCardView } from "../src/ui/apps/evolution-preview.mjs";
import { evolutionErrors, newEvolution } from "../src/core/items/evolutions.mjs";

const L = (k) => k.split(".").at(-1);
const F = (k, d) => `${k.split(".").at(-1)}:${JSON.stringify(d)}`;

describe("costs (owner 2026-11-29)", () => {
  const roll = (cost) => ({ cost });
  it("the item's own cost is paid on every use, each roll adds its own", () => {
    const rules = { useCost: { resource: "mp", amount: 5 } };
    expect(useCosts(rules, [])).toEqual([{ resource: "mp", amount: 5 }]);
    expect(useCosts(rules, [roll({ resource: "mp", amount: 2 }), roll({ resource: "sta", amount: 3 })])).toEqual([{ resource: "mp", amount: 7 }, { resource: "sta", amount: 3 }]);
  });
  it("a roll that replaces the cost is paid instead of the item's", () => {
    const rules = { useCost: { resource: "mp", amount: 5 } };
    expect(useCosts(rules, [roll({ resource: "sta", amount: 10, mode: "replace" })])).toEqual([{ resource: "sta", amount: 10 }]);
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

describe("evolution reward page and preview (board 94)", () => {
  const base = () => ({ ...defaultItemRules(), kind: "magic", rarity: "uncommon", dice: [{ ...newDice("d1"), label: "Spin" }], evolutions: [{ ...newEvolution("e1"), name: "Perfect", reward: { effects: [{ id: "x", text: "Knocks prone", discovery: "revealed" }], look: { name: "Perfect Spin", rarity: "rare" } } }] });
  it("the reward page edits the new look, and switching to 'turn into' keeps only that", () => {
    const b = base();
    let r = rewardDraft(b, 0);
    expect(r.evoLook).toEqual({ name: "Perfect Spin", rarity: "rare" });
    r = rewardCardEdit(r, "evoLook.name", "");
    expect(rewardBack(b, 0, r).evolutions[0].reward).toEqual({ effects: b.evolutions[0].reward.effects, look: { rarity: "rare" } });
    r = rewardCardEdit(rewardCardEdit(r, "evoMode", "becomes"), "becomes", "Item.abc");
    expect(rewardBack(b, 0, r).evolutions[0].reward).toEqual({ becomes: "Item.abc", look: { rarity: "rare" } });
    expect(rewardCardView({ draft: r, name: "Perfect", branch: false, choices: [{ value: "Item.abc", label: "Big Spin" }], itemOf: () => ({ name: "Big Spin", img: "x.png" }), L }).becomes.picked).toEqual({ name: "Big Spin", img: "x.png" });
  });
  it("an empty 'turns into' is a problem", () => {
    const evo = { ...newEvolution("e1"), name: "E", reward: { becomes: "" } };
    expect(evolutionErrors([evo], () => [])).toContain("evolutions.0.reward.becomes: pick what it turns into");
  });
  it("the preview shows the item now, or with the reward added and the new name", () => {
    const b = base();
    const now = previewSource({ draft: b, name: "Basic Spin", img: "a.png", rewardEdit: null, evoIndex: 0, mode: "now", itemOf: () => null, L, F });
    expect(now).toMatchObject({ has: true, evolved: false, name: "Basic Spin" });
    const ev = previewSource({ draft: b, name: "Basic Spin", img: "a.png", rewardEdit: null, evoIndex: 0, mode: "evolved", itemOf: () => null, L, F });
    expect(ev).toMatchObject({ evolved: true, name: "Perfect Spin", evoName: "Perfect" });
    expect(ev.draft.rarity).toBe("rare");
    expect(ev.draft.effects.map((e) => e.text)).toEqual(["Knocks prone"]);
    // While a reward is edited the preview is the whole item, not the reward alone.
    const inReward = previewSource({ draft: rewardDraft(b, 0), name: "Basic Spin", img: "a.png", rewardEdit: { e: 0, base: b }, evoIndex: 0, mode: "now", itemOf: () => null, L, F });
    expect(inReward.draft.dice.map((d) => d.label)).toEqual(["Spin"]);
    const turned = previewSource({ draft: { ...b, evolutions: [{ ...b.evolutions[0], reward: { becomes: "Item.z" } }] }, name: "Basic Spin", img: "a.png", rewardEdit: null, evoIndex: 0, mode: "evolved", itemOf: () => ({ name: "Big Spin", img: "z.png", rules: { ...defaultItemRules() } }), L, F });
    expect(turned).toMatchObject({ evolved: true, name: "Big Spin", img: "z.png" });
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
