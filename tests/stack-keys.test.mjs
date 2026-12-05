import { describe, it, expect } from "vitest";
import { applyMany, manyChanges } from "../src/core/items/many-edit.mjs";
import { planStackRepair } from "../src/core/items/stack-repair.mjs";

describe("stack keys stay per item (owner 2026-12-05)", () => {
  it("Edit many making items stackable gives each its own key; one that had a key keeps it", () => {
    const base = { stack: null, rarity: "common" };
    const c = manyChanges(base, { stack: { key: "stkFIRST", max: 5 }, rarity: "common" });
    let n = 0;
    const key = () => `stkNEW${n++}`;
    const iron = applyMany({ stack: null }, c, { newKey: key });
    const wood = applyMany({ stack: null }, c, { newKey: key });
    const old = applyMany({ stack: { key: "stkOLD", max: 99 } }, c, { newKey: key });
    expect(iron.stack).toEqual({ key: "stkNEW0", max: 5 });
    expect(wood.stack).toEqual({ key: "stkNEW1", max: 5 });
    expect(old.stack).toEqual({ key: "stkOLD", max: 5 });
  });

  it("changes that leave the stack alone keep keys untouched", () => {
    const c = manyChanges({ rarity: "common" }, { rarity: "rare" });
    expect(applyMany({ rarity: "common", stack: { key: "a", max: 5 } }, c, { newKey: () => "x" }).stack.key).toBe("a");
  });

  it("repair: the oldest keeps the shared key, the others get new ones, their copies follow", () => {
    let n = 0;
    const plan = planStackRepair(
      [{ uuid: "Item.iron", key: "k", created: 1 }, { uuid: "Item.wood", key: "k", created: 2 }, { uuid: "Item.stone", key: "k", created: 3 }, { uuid: "Item.solo", key: "s", created: 1 }],
      [{ uuid: "Actor.a.Item.1", key: "k", origin: "Item.wood" }, { uuid: "Actor.a.Item.2", key: "k", origin: "Item.iron" }, { uuid: "Actor.a.Item.3", key: "other", origin: "Item.stone" }],
      () => `n${n++}`
    );
    expect(plan.world).toEqual([{ uuid: "Item.wood", key: "n0" }, { uuid: "Item.stone", key: "n1" }]);
    expect(plan.copies).toEqual([{ uuid: "Actor.a.Item.1", key: "n0" }]);
  });

  it("repair writes nothing when every key is unique", () => {
    expect(planStackRepair([{ uuid: "a", key: "1" }, { uuid: "b", key: "2" }], [], () => "x")).toEqual({ world: [], copies: [] });
  });
});
