import { describe, it, expect } from "vitest";
import { effectStart, EFFECT_STARTS, newItemData, NEW_ITEM_TYPE } from "../src/core/creation/new-document.mjs";
import { validateEffect } from "../src/core/effects/template.mjs";

describe("quick creation (board 23)", () => {
  it("every effect starting setup is a valid effect and does what its tile says", () => {
    for (const id of EFFECT_STARTS) {
      const problems = [];
      validateEffect(effectStart(id), (f, m) => problems.push(`${f}: ${m}`));
      expect(problems, id).toEqual([]);
    }
    expect(effectStart("dot")).toMatchObject({ nature: "harmful", turns: 3, triggers: { end: { on: true } } });
    expect(effectStart("hot").triggers.start.payloads[0]).toMatchObject({ op: "fill", amount: { value: "1d4" } });
    expect(effectStart("boost")).toMatchObject({ mode: "passive", modifiers: [{ value: 1 }] });
    expect(effectStart("condition").mode).toBe("permanent");
    expect(effectStart("once").triggers.apply.on).toBe(true);
  });
  it("a new item is never locked to a dnd5e type (owner 2026-12-05): items are loot, skills features", () => {
    const r = newItemData({ name: " Stormcaller ", rarity: "epic", folder: "f1", img: "x.webp" });
    expect(r.ok).toBe(true);
    expect(r.data).toMatchObject({ name: "Stormcaller", type: NEW_ITEM_TYPE, folder: "f1", img: "x.webp", flags: { buxaframework: { item: { rarity: "epic", kind: "item" } } } });
    expect(NEW_ITEM_TYPE).toBe("loot");
    expect(newItemData({ name: "Bolt", magic: true }).data).toMatchObject({ type: "feat", flags: { buxaframework: { item: { kind: "magic" } } } });
    expect(newItemData({ name: "" })).toMatchObject({ ok: false });
    expect(newItemData({ name: "Odd", rarity: "nope", kind: "weapon" }).data).toMatchObject({ type: "loot", flags: { buxaframework: { item: { rarity: "common" } } } });
  });
});

import { newCount, newNames } from "../src/core/creation/new-document.mjs";
describe("several at once (owner 2026-12-05)", () => {
  it("keeps the count between 1 and 50 and numbers the names", () => {
    expect([newCount("5"), newCount("0"), newCount("999"), newCount("abc"), newCount(2.7)]).toEqual([5, 1, 50, 1, 2]);
    expect(newNames("Bandit", 1)).toEqual(["Bandit"]);
    expect(newNames("Bandit", 3)).toEqual(["Bandit 1", "Bandit 2", "Bandit 3"]);
  });
});
