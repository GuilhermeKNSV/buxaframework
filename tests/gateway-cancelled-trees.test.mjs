import { describe, it, expect } from "vitest";
import { defaultTree } from "../src/core/trees/tree.mjs";
import { createTrees } from "../src/services/trees.mjs";

// A preUpdate hook that cancels a tree write: the gateway says { ok: true, cancelled: true } and nothing was saved.
const n = (o = {}) => ({ x: 0, y: 0, ranks: [{ cost: 1, rewards: [] }], ...o });

function world() {
  const flags = { buxaframework: { tree: { ...defaultTree("Mage"), assigned: ["hero"], earn: { levels: { on: true, every: 1, points: 1 }, gm: true, item: { on: false, uuids: [] } },
    nodes: { s: n({ start: true, ranks: [{ cost: 1, rewards: [{ kind: "item", uuid: "Item.sword" }] }] }) }, links: [] } } };
  const doc = { id: "t1", _source: { flags } };
  const hero = { id: "hero", isOwner: true, _source: { flags: {} } };
  const state = { cancel: false };
  const gateway = { updateFlag: async (target, key, produce) => {
    if (state.cancel) return { ok: true, changed: false, cancelled: true };
    const f = (target._source.flags.buxaframework ??= {});
    f[key] = produce(f[key]);
    return { ok: true };
  } };
  const applied = [];
  const rewards = { apply: async (a, r) => { applied.push(r.uuid); return { made: r.uuid }; }, undo: async (a, rec) => { applied.splice(applied.indexOf(rec.made), 1); } };
  const svc = createTrees({ gateway, docs: { all: () => [doc], create: async () => null, remove: async () => {}, actor: () => hero }, levelOf: () => 5, isGM: () => true, rewards });
  return { svc, hero, applied, state };
}

describe("a cancelled tree write is a failure", () => {
  it("learning: the rank was not saved, so the reward is taken back and the learn fails", async () => {
    const { svc, hero, applied, state } = world();
    state.cancel = true;
    expect((await svc.learn("t1", hero, "s")).ok).toBe(false);
    expect(applied).toEqual([]);
  });
  it("refund: the rank stays, so its reward is not undone", async () => {
    const { svc, hero, applied, state } = world();
    await svc.learn("t1", hero, "s");
    state.cancel = true;
    expect((await svc.refund("t1", hero, "s")).ok).toBe(false);
    expect(applied).toEqual(["Item.sword"]);
  });
  it("reset: nothing was forgotten, so nothing is undone", async () => {
    const { svc, hero, applied, state } = world();
    await svc.learn("t1", hero, "s");
    state.cancel = true;
    expect((await svc.reset("t1", hero)).ok).toBe(false);
    expect(applied).toEqual(["Item.sword"]);
  });
  it("points given and trees unlocked report the failure", async () => {
    const { svc, hero, state } = world();
    state.cancel = true;
    expect((await svc.givePoints("t1", hero, 1)).ok).toBe(false);
    hero._source.flags = {};
    const other = { id: "pal", _source: { flags: {} } };
    expect((await svc.unlock("t1", other)).ok).toBe(false);
  });
});
