// Owner 2026-11-27 (board 83): Save for all overwrites every copy; each keeps its own state.
import { describe, it, expect } from "vitest";
import { updateCopyData, rewriteData, countIn, isCopyOf } from "../src/core/items/save-for-all.mjs";

const W = "Item.world1";
const rules = (o = {}) => ({ schemaVersion: 1, rarity: "common", dice: [], increases: [], effects: [], ...o });
const copy = (r, extra = {}) => ({ name: "Old", img: "a.webp", system: { quantity: 4 }, flags: { buxaframework: { origin: W, item: r, usage: { used: 2 } } }, ...extra });

describe("save for all", () => {
  const old = rules({ rarity: "common" });
  const next = { rules: rules({ rarity: "epic" }), name: "New", img: "b.webp" };
  it("a copy that follows the world item takes the new rules, name and picture, and keeps quantity and charges used", () => {
    const d = updateCopyData(copy(old), next, old, false);
    expect(d.flags.buxaframework.item.rarity).toBe("epic");
    expect([d.name, d.img, d.system.quantity, d.flags.buxaframework.usage.used]).toEqual(["New", "b.webp", 4, 2]);
  });
  it("a copy with its own changes keeps them unless forced", () => {
    const mine = rules({ rarity: "common", dice: [{ id: "d" }] });
    const soft = updateCopyData(copy(mine), next, old, false);
    expect(soft.flags.buxaframework.item.dice).toEqual([{ id: "d" }]);
    expect(soft.name).toBe("Old");
    const hard = updateCopyData(copy(mine), next, old, true);
    expect(hard.flags.buxaframework.item.dice).toEqual([]);
    expect(hard.name).toBe("New");
  });
  it("finds copies packed inside a bag on the ground, at any depth, and counts them", () => {
    const bag = { name: "Bag", flags: { buxaframework: { bagContents: [{ id: "x", data: copy(old) }, { id: "y", data: { name: "Other", flags: {} } }] } } };
    expect(countIn(bag, W, old)).toEqual({ n: 1, own: 0 });
    const r = rewriteData(bag, W, next, old, false);
    expect(r.count).toBe(1);
    expect(r.data.flags.buxaframework.bagContents[0].data.name).toBe("New");
    expect(bag.flags.buxaframework.bagContents[0].data.name).toBe("Old");
    expect(isCopyOf({ flags: { buxaframework: { origin: "Item.other" } } }, W)).toBe(false);
  });
});
