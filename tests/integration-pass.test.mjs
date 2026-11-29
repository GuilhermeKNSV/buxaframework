import { describe, it, expect, vi } from "vitest";
import { optionFor, picksDocuments } from "../src/ui/base/select-drop.mjs";
import { readUseItem, useItemEdit, useItemView, createUseItemRule } from "../src/ui/apps/use-item.mjs";
import { createTreeRewards } from "../src/services/tree-rewards.mjs";
import { readTree } from "../src/core/trees/tree.mjs";
import { auraTargets, readSummon, summonEdit } from "../src/core/summons/summon.mjs";
import { evolutionErrors, newEvolution, newQuest } from "../src/core/items/evolutions.mjs";

const ID16 = "abcdefghijklmnop";

describe("dragging documents onto pickers (owner 2026-11-29)", () => {
  it("picks the matching choice, also from a compendium copy; other lists don't take drops", () => {
    const values = ["", `Item.${ID16}`, `JournalEntry.${"q".repeat(16)}`];
    expect(picksDocuments(values)).toBe(true);
    expect(picksDocuments(["", "hp", "mp"])).toBe(false);
    expect(optionFor(values, `Item.${ID16}`)).toBe(`Item.${ID16}`);
    expect(optionFor(values, `Compendium.world.items.Item.${ID16}`)).toBe(`Item.${ID16}`);
    expect(optionFor(values, `Item.${"z".repeat(16)}`)).toBeNull();
  });
});

describe("needs an item to use", () => {
  it("edits the rule on the Dice page", () => {
    let d = useItemEdit({}, "useItem.uuid", "Item.arrow");
    d = useItemEdit(d, "useItem.amount", "2000");
    d = useItemEdit(d, "useItem.consume", true);
    expect(readUseItem(d.useItem)).toEqual({ uuid: "Item.arrow", amount: 999, consume: true });
    expect(useItemEdit(d, "useItem.uuid", "").useItem).toBeUndefined();
    expect(useItemView(d, [{ value: "Item.arrow", label: "Arrow" }], (k) => k).items.find((o) => o.selected).value).toBe("Item.arrow");
  });
  it("refuses without enough, uses them up after", async () => {
    const arrows = { name: "Arrow", type: "consumable", _stats: { duplicateSource: "Item.arrow" }, _source: { system: { quantity: 3 }, flags: {} }, update: vi.fn(), delete: vi.fn() };
    const env = { game: { i18n: { localize: (k) => k, format: (k) => k } }, ui: { notifications: { warn: vi.fn() } }, foundry: { utils: { fromUuidSync: () => null } } };
    const rule = createUseItemRule({ env });
    const item = { actor: { items: [arrows] } };
    expect(rule.gate(item, { useItem: { uuid: "Item.arrow", amount: 5 } })).toEqual({ ok: false, reason: "needs-item" });
    expect(rule.gate(item, { useItem: { uuid: "Item.arrow", amount: 2 } })).toBeNull();
    await rule.after(item, { useItem: { uuid: "Item.arrow", amount: 2, consume: true } });
    expect(arrows.update).toHaveBeenCalledWith({ "system.quantity": 1 });
  });
});

describe("skill tree rewards: money and journals", () => {
  it("reads them, gives them and takes them back on refund", async () => {
    const tree = readTree({ schemaVersion: 1, name: "T", nodes: { n: { id: "n", x: 0, y: 0, ranks: [{ cost: 1, rewards: [{ kind: "money", cur: "gold", amount: 50 }, { kind: "journal", uuid: "JournalEntry.x" }, { kind: "money" }] }] } } });
    expect(tree.nodes.n.ranks[0].rewards).toEqual([{ kind: "money", cur: "gold", amount: 50 }, { kind: "journal", uuid: "JournalEntry.x" }]);
    const wallet = { add: vi.fn() };
    const journals = { reveal: vi.fn(async () => ({ u1: null })), restore: vi.fn() };
    const r = createTreeRewards({ moduleId: "buxaframework", docs: {}, skills: {}, effects: {}, wallet, journals });
    const money = await r.apply({}, { kind: "money", cur: "gold", amount: 50 }, {});
    const jr = await r.apply({}, { kind: "journal", uuid: "JournalEntry.x" }, {});
    expect(wallet.add).toHaveBeenCalledWith({}, "gold", 50);
    await r.undo({}, money);
    await r.undo({}, jr);
    expect(wallet.add).toHaveBeenLastCalledWith({}, "gold", -50);
    expect(journals.restore).toHaveBeenCalledWith("JournalEntry.x", { u1: null });
  });
});

describe("summons: a specific actor, and what a summon counts as", () => {
  it("an aura can reach one chosen actor; a summon can count as categories", () => {
    const tokens = [{ id: "a", actorUuid: "Scene.s.Token.t.Actor.x", baseUuid: "Actor.hero", x: 0, y: 0, disposition: 1 }, { id: "b", actorUuid: "Actor.other", x: 0, y: 0, disposition: 1 }];
    expect(auraTargets({ who: "actor", actor: "Actor.hero", range: 3 }, { center: { x: 0, y: 0 }, summon: { id: "w", disposition: 1, by: "Actor.z" }, tokens, gridSize: 100 })).toEqual(["a"]);
    expect(summonEdit(readSummon(undefined), { kind: "list", field: "categories", id: "undead" }).categories).toEqual(["undead"]);
  });
});

describe("evolution quests done by reading a journal", () => {
  it("a checkbox quest may name a journal", () => {
    const evo = { ...newEvolution("e"), name: "E", quests: [{ ...newQuest("q", "check"), name: "Read the letter", read: "JournalEntry.x" }] };
    expect(evolutionErrors([evo], () => [])).toEqual([]);
    expect(evolutionErrors([{ ...evo, quests: [{ ...evo.quests[0], read: 5 }] }], () => []).join()).toContain("read");
  });
});
