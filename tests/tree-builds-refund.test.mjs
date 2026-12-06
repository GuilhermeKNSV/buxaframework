import { describe, it, expect } from "vitest";
import { createTreeBuilds } from "../src/services/tree-builds.mjs";

// A swap that costs an item: if the reset then fails (not ok, or throws), the item comes back.
const fakeTrees = (reset) => {
  const prog = { active: 1, builds: [{ name: "Fire", nodes: ["s", "a"] }, { name: "Ice", nodes: ["s", "b"] }], ranks: { s: 1, b: 1 }, ledger: [] };
  const tree = { builds: { on: true, swap: "item", items: ["Item.tome"] }, nodes: {} };
  return {
    get: () => ({ tree }),
    view: () => ({ tree, prog }),
    updateProgress: async () => ({ ok: true }),
    reset,
    learn: async () => ({ ok: true })
  };
};
const priced = (reset) => {
  const bag = { tomes: 1 };
  const takeItem = async () => { if (bag.tomes < 1) return false; bag.tomes -= 1; return async () => { bag.tomes += 1; }; };
  return { bag, builds: createTreeBuilds({ trees: fakeTrees(reset), takeItem }) };
};
const hero = { uuid: "Actor.hero", id: "hero" };

describe("tree builds: swap price refunded when the reset fails", () => {
  it("reset returns not ok: the item is given back", async () => {
    const { bag, builds } = priced(async () => ({ ok: false, reason: "failed" }));
    expect((await builds.swap("t1", hero, 0)).ok).toBe(false);
    expect(bag.tomes).toBe(1);
  });
  it("reset throws: the item is given back and the swap reports failure", async () => {
    const { bag, builds } = priced(async () => { throw new Error("boom"); });
    const r = await builds.swap("t1", hero, 0);
    expect(r.ok).toBe(false);
    expect(bag.tomes).toBe(1);
  });
  it("reset works: the item stays used up", async () => {
    const { bag, builds } = priced(async () => ({ ok: true }));
    expect((await builds.swap("t1", hero, 0)).ok).toBe(true);
    expect(bag.tomes).toBe(0);
  });
});
