import { describe, it, expect } from "vitest";
import { effectStart, EFFECT_STARTS, newItemData, ITEM_KINDS } from "../src/core/creation/new-document.mjs";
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
  it("a new item gets its type from 'what is it', its rarity and kind in Buxa's rules, and lands in the folder", () => {
    const r = newItemData({ name: " Stormcaller ", rarity: "epic", kind: "weapon", magic: true, folder: "f1", img: "x.webp" });
    expect(r.ok).toBe(true);
    expect(r.data).toMatchObject({ name: "Stormcaller", type: "weapon", folder: "f1", img: "x.webp", flags: { buxaframework: { item: { rarity: "epic", kind: "magic" } } } });
    expect(newItemData({ name: "", kind: "loot" })).toMatchObject({ ok: false });
    expect(newItemData({ name: "Odd", rarity: "nope", kind: "zzz" }).data).toMatchObject({ type: "weapon", flags: { buxaframework: { item: { rarity: "common" } } } });
    expect(ITEM_KINDS.map((k) => k.type)).toEqual(["weapon", "equipment", "consumable", "tool", "loot", "container", "feat"]);
  });
});
