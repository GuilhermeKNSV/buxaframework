import { describe, it, expect, vi } from "vitest";
import { newRow, stackRowErrors, checkNeeds, compare, chanceHits, ifDamageFormula, rowWords } from "../src/core/items/stack-rows.mjs";
import { createItemStacks } from "../src/services/item-stacks.mjs";
import { validateItemRules, defaultItemRules } from "../src/core/items/rules.mjs";

const row = (kind, o = {}) => ({ ...newRow(`r${Math.random().toString(36).slice(2, 7)}`, kind), uuid: "Item.holy", ...o });

describe("item stack rows (board 68 C)", () => {
  it("new rows are valid once a stack is picked; bad rows are explained", () => {
    expect(stackRowErrors([row("need"), row("take"), row("give"), row("if")])).toEqual([]);
    expect(stackRowErrors(undefined)).toEqual([]);
    expect(stackRowErrors([{ ...newRow("x", "give"), uuid: "", chance: 0 }]).length).toBe(2);
    expect(validateItemRules({ ...defaultItemRules(), stacks: [row("need")] })).toEqual([]);
  });

  it("needs: met, not met (blocked), not met but works without the rest, no target", () => {
    const rows = [row("need", { cmp: "min", n: 3 }), row("give")];
    expect(checkNeeds(rows, () => 3)).toEqual({ ok: true, until: 2 });
    expect(checkNeeds(rows, () => 2)).toMatchObject({ ok: false, have: 2 });
    expect(checkNeeds([row("give"), row("need", { ifNot: "skip", n: 5 }), row("give")], () => 1)).toEqual({ ok: true, until: 1 });
    expect(checkNeeds([row("need", { who: "target" })], () => null)).toMatchObject({ ok: false, have: 0 });
    expect(compare("exact", 5, 5) && compare("max", 2, 3) && !compare("min", 2, 3)).toBe(true);
  });

  it("chance, damage per stack, and the words on the card", () => {
    expect(chanceHits(20, 20)).toBe(true);
    expect(chanceHits(20, 21)).toBe(false);
    expect(chanceHits(100, 99)).toBe(true);
    expect(ifDamageFormula("1d6", true, 3)).toBe("3d6");
    expect(ifDamageFormula("2d4+1", false, 3)).toBe("2d4+1");
    const L = (k) => k.split(".").pop();
    const F = (k, d) => `${L(k)}${JSON.stringify(d)}`;
    expect(rowWords(row("give", { chance: 20 }), { L, F, nameOf: () => "Bleed" })).toMatch(/giveChance.*Bleed.*20/);
  });
});

describe("item stacks service", () => {
  function setup({ isGM = false, targets = [], d100 = 10 } = {}) {
    const user = { uuid: "Actor.u", name: "Aria", isOwner: true };
    const items = { "Item.holy": { name: "Holy Power" }, "Item.bleed": { name: "Bleed" }, "Item.bless": { name: "Blessing" } };
    const on = new Map([["Actor.u", [{ id: "e1", instance: { template: "Item.holy", stacks: 4 } }]], ["Actor.t", [{ id: "e2", instance: { template: "Item.bleed", stacks: 3 } }]]]);
    const effects = {
      list: (a) => on.get(a.uuid) ?? [],
      apply: vi.fn(async (_a, _u, o) => ({ ok: true, stacks: o.count, added: o.count, turns: null })),
      takeStacks: vi.fn(async () => ({ ok: true, stacks: 1 }))
    };
    const stacks = createItemStacks({
      effects, roll: async (f) => ({ total: f === "1d100" ? d100 : 9 }), now: () => 1,
      docs: { targets: () => targets, fromUuid: async (u) => items[u] ?? ({ "Actor.t": targets[0] })[u] ?? null, user: () => ({ id: "p1", isGM }) }
    });
    return { stacks, effects, item: { uuid: "Item.sword", name: "Sword", actor: user } };
  }
  const target = { uuid: "Actor.t", name: "Drake", isOwner: false, documentName: "Actor" };

  it("Holy Power: needs 3, uses 3 up, gives Blessing on hit to the target (waits for the GM)", async () => {
    const { stacks, effects, item } = setup({ targets: [target] });
    const rules = { stacks: [row("need", { n: 3 }), row("take", { n: 3 }), row("give", { uuid: "Item.bless", n: 2, on: "hit" })] };
    expect(stacks.check(item, rules)).toEqual({ ok: true, until: 3 });
    const out = await stacks.run(item, rules);
    expect(effects.takeStacks).toHaveBeenCalledWith(item.actor, "e1", 3, { force: true, reason: "used" });
    expect(out[0]).toMatchObject({ ok: true, took: 3 });
    expect(out[1]).toMatchObject({ pending: true, name: "Blessing ×2", target: "Actor.t", stack: { row: rules.stacks[2].id } });
  });

  it("not enough: the item cannot be used", () => {
    const { stacks, item } = setup();
    expect(stacks.check(item, { stacks: [row("need", { n: 5 })] })).toMatchObject({ ok: false, reason: "stack-needs" });
  });

  it("if the target has 3 Bleed: +1d6 per stack is rolled at once", async () => {
    const { stacks, item } = setup({ targets: [target] });
    const out = await stacks.run(item, { stacks: [row("if", { uuid: "Item.bleed", n: 3 })] });
    expect(out[0]).toMatchObject({ ok: true, stacks: 3, lines: [{ kind: "roll", formula: "3d6", total: 9 }] });
  });

  it("GM Apply: the chance is rolled then (20%: a 64 misses, a 10 lands)", async () => {
    const miss = setup({ isGM: true, targets: [target], d100: 64 });
    const rules = { stacks: [row("give", { uuid: "Item.bleed", chance: 20, on: "hit" })] };
    miss.stacks.check(miss.item, rules);
    const entry = { item: "Item.sword", target: "Actor.t", by: "p1", stack: { row: rules.stacks[0].id } };
    const docsItem = { _source: { flags: { buxaframework: { item: { ...defaultItemRules(), stacks: rules.stacks } } } } };
    const viaGm = (s) => createItemStacks({ effects: s.effects, roll: async () => ({ total: s === miss ? 64 : 10 }), docs: { targets: () => [], fromUuid: async (u) => (u === "Item.sword" ? docsItem : u === "Actor.t" ? target : { name: "Bleed" }), user: () => ({ id: "gm", isGM: true }) } });
    expect(await viaGm(miss).confirm(entry)).toMatchObject({ ok: true, missed: true, chance: 20, d100: 64 });
    const hit = setup({ isGM: true, targets: [target] });
    expect(await viaGm(hit).confirm(entry)).toMatchObject({ ok: true, stacks: 1 });
    expect(hit.effects.apply).toHaveBeenCalled();
  });
});
