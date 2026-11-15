import { describe, it, expect } from "vitest";
import { defaultTree, readTree, graphOf, boundsOf, treeProblems } from "../src/core/trees/tree.mjs";
import { readProgress, emptyProgress, levelPoints, pointsOf, nodeState, withRank, canRefund, withoutRank } from "../src/core/trees/progress.mjs";

const mk = (nodes, links, extra = {}) => readTree({ ...defaultTree("Mage"), nodes, links, ...extra });
const n = (o = {}) => ({ x: 0, y: 0, ranks: [{ cost: 1, rewards: [] }], ...o });
const ctx = (o = {}) => ({ level: 5, hasItem: () => false, learnedTree: () => false, pointsLeft: 10, ...o });

describe("skill trees: data (board 59)", () => {
  it("reads a tree and drops what is broken", () => {
    const t = mk({ a: n({ start: true, ranks: [{ cost: 1, rewards: [{ kind: "item", uuid: "Item.x" }, { kind: "item" }, { kind: "nope" }] }] }), "bad id!": n(), b: n({ size: "huge", shape: "round" }) },
      [{ a: "a", b: "b" }, { a: "b", b: "a" }, { a: "a", b: "ghost" }, { a: "a", b: "a" }]);
    expect(Object.keys(t.nodes)).toEqual(["a", "b"]);
    expect(t.nodes.a.ranks[0].rewards).toEqual([{ kind: "item", uuid: "Item.x" }]);
    expect(t.nodes.b).toMatchObject({ size: "sm", shape: "round" });
    expect(t.links).toEqual([{ a: "a", b: "b", both: false }]);
    expect(readTree({ schemaVersion: 2 })).toBeNull();
    expect(treeProblems(mk({ a: n() }, []))).toEqual(["no-start"]);
  });
  it("graph and bounds", () => {
    const t = mk({ a: n({ x: -10, y: 5, start: true }), b: n({ x: 30, y: 40 }), c: n({ x: 0, y: -20 }) }, [{ a: "a", b: "b" }, { a: "b", b: "c", both: true }]);
    const g = graphOf(t);
    expect(g.into.get("b").sort()).toEqual(["a", "c"]);
    expect(g.out.get("c")).toEqual(["b"]);
    expect(boundsOf(t)).toEqual({ x: -10, y: -20, w: 40, h: 60 });
  });
});

describe("skill trees: points and learning", () => {
  const t = mk({
    s: n({ start: true }), a: n({ ranks: [{ cost: 1, rewards: [] }, { cost: 2, rewards: [] }] }), b: n({ needs: [{ kind: "level", min: 10 }] }),
    h: n({ hidden: "shape", needs: [{ kind: "item", uuid: "Item.heart" }] })
  }, [{ a: "s", b: "a" }, { a: "a", b: "b" }, { a: "s", b: "h" }], { earn: { levels: { on: true, every: 5, points: 1 }, gm: true, item: { on: false, uuids: [] } } });

  it("one point every 5 levels, plus the GM's and items'", () => {
    expect(levelPoints(t, 4)).toBe(0);
    expect(levelPoints(t, 10)).toBe(2);
    const p = { ...emptyProgress(), gm: 2, item: 1, ranks: { s: 1, a: 2 } };
    expect(pointsOf(t, p, 10)).toEqual({ earned: 5, spent: 4, left: 1 });
  });
  it("start nodes first, then along the lines; needs and points are checked", () => {
    let p = emptyProgress();
    expect(nodeState(t, p, "s", ctx()).state).toBe("can");
    expect(nodeState(t, p, "a", ctx()).reason).toBe("path");
    p = withRank(p, "s");
    expect(nodeState(t, p, "a", ctx()).state).toBe("can");
    expect(nodeState(t, p, "a", ctx({ pointsLeft: 0 })).reason).toBe("points");
    p = withRank(withRank(p, "a"), "a");
    expect(nodeState(t, p, "a", ctx()).state).toBe("maxed");
    expect(nodeState(t, p, "b", ctx()).reason).toBe("needs");
    expect(nodeState(t, p, "b", ctx({ level: 10 })).state).toBe("can");
  });
  it("hidden until its needs are met (a shape, or nothing)", () => {
    const p = withRank(emptyProgress(), "s");
    expect(nodeState(t, p, "h", ctx())).toMatchObject({ state: "hidden", show: true });
    expect(nodeState(t, p, "h", ctx({ hasItem: (u) => u === "Item.heart" })).state).toBe("can");
  });
  it("refunds: last rank first, and never cutting a learned node off", () => {
    let p = withRank(withRank(withRank(emptyProgress(), "s", ["did-s"]), "a", ["did-a1"]), "a", ["did-a2"]);
    expect(canRefund(t, p, "s")).toEqual({ ok: false, reason: "needed" });
    const r = canRefund(t, p, "a");
    expect(r.entry.did).toEqual(["did-a2"]);
    p = withoutRank(p, "a");
    expect(p.ranks.a).toBe(1);
    expect(p.ledger.map((e) => e.did[0])).toEqual(["did-s", "did-a1"]);
    p = withoutRank(p, "a");
    expect(canRefund(t, p, "s").ok).toBe(true);
    expect(readProgress(p).ranks).toEqual({ s: 1 });
  });
  it("stays fast on a very big tree (3000 nodes)", () => {
    const nodes = {};
    const links = [];
    for (let i = 0; i < 3000; i++) { nodes[`n${i}`] = n({ x: i % 60, y: Math.floor(i / 60), start: i === 0 }); if (i) links.push({ a: `n${i - 1}`, b: `n${i}`, both: true }); }
    const big = mk(nodes, links);
    let p = emptyProgress();
    for (let i = 0; i < 400; i++) p = withRank(p, `n${i}`);
    const t0 = performance.now();
    for (const id of Object.keys(big.nodes)) nodeState(big, p, id, ctx({ pointsLeft: 999 }));
    const r = canRefund(big, p, "n399");
    expect(performance.now() - t0).toBeLessThan(400);
    expect(r.ok).toBe(true);
    expect(canRefund(big, p, "n200").ok).toBe(false);
  });
});

import { createTrees } from "../src/services/trees.mjs";
describe("trees service", () => {
  const world = (progress = "individual") => {
    const flags = { buxaframework: { tree: { ...defaultTree("Mage"), progress, assigned: ["hero", "pal"], earn: { levels: { on: true, every: 5, points: 1 }, gm: true, item: { on: true, uuids: ["Item.heart"] } },
      nodes: { s: n({ start: true }), a: n({ ranks: [{ cost: 1, rewards: [{ kind: "item", uuid: "Item.sword" }] }] }) }, links: [{ a: "s", b: "a" }] } } };
    const doc = { id: "t1", _source: { flags } };
    const actors = { hero: { id: "hero", isOwner: true, _source: { flags: {} } }, pal: { id: "pal", _source: { flags: {} } } };
    const write = (target, key, produce) => { const f = (target._source.flags.buxaframework ??= {}); f[key] = produce(f[key]); return { ok: true }; };
    const gateway = { updateFlag: async (target, key, produce) => write(target, key, produce) };
    const applied = [];
    const rewards = { apply: async (actor, reward) => { applied.push(reward.uuid); return { made: reward.uuid }; }, undo: async (actor, rec) => { applied.splice(applied.indexOf(rec.made), 1); } };
    const svc = createTrees({ gateway, docs: { all: () => [doc], create: async () => null, remove: async () => {}, actor: (id) => actors[id] }, levelOf: (a) => (a.id === "hero" ? 10 : 5), isGM: () => true, rewards });
    return { svc, actors, applied, doc };
  };
  it("points from levels, the GM and items; learning applies rewards and records them; refund undoes them", async () => {
    const { svc, actors, applied } = world();
    const hero = actors.hero;
    expect(svc.view("t1", hero).points.left).toBe(2);
    await svc.givePoints("t1", hero, 1);
    await svc.itemPoint("t1", hero, "Item.heart");
    expect((await svc.itemPoint("t1", hero, "Item.rock")).reason).toBe("not-accepted");
    expect(svc.view("t1", hero).points.left).toBe(4);
    expect((await svc.learn("t1", hero, "a")).reason).toBe("path");
    await svc.learn("t1", hero, "s");
    expect(await svc.learn("t1", hero, "a")).toEqual({ ok: true, rank: 1 });
    expect(applied).toEqual(["Item.sword"]);
    expect(svc.view("t1", hero).points.left).toBe(2);
    expect((await svc.refund("t1", hero, "s")).reason).toBe("needed");
    await svc.refund("t1", hero, "a");
    expect(applied).toEqual([]);
    expect(svc.view("t1", actors.pal).prog.ranks).toEqual({});
  });
  it("shared trees: one progress, the lowest level earns", async () => {
    const { svc, actors, doc } = world("shared");
    expect(svc.view("t1", actors.hero).points.left).toBe(1);
    await svc.learn("t1", actors.hero, "s");
    expect(svc.view("t1", actors.pal).prog.ranks).toEqual({ s: 1 });
    expect(doc._source.flags.buxaframework.shared.ranks).toEqual({ s: 1 });
  });
});

import { nodeCard } from "../src/ui/trees/node-card.mjs";
describe("tree node card", () => {
  const L = (k) => k;
  const F = (k, d) => `${k}:${JSON.stringify(d)}`;
  const ctx = { localize: L, format: F, info: (u) => ({ name: u.slice(5), img: "x.png", rarity: "rare" }), statLabel: (t) => t.key, treeName: () => "Demon", canRefund: true };
  const node = readTree({ ...defaultTree("Mage"), nodes: { iw: { x: 0, y: 0, label: "Iron Will", rarity: "rare", ranks: [1, 2, 3].map(() => ({ cost: 1, rewards: [{ kind: "stat", target: { kind: "resource", key: "hp", field: "max" }, mode: "percent", value: 1 }] })).concat([{ cost: 2, rewards: [{ kind: "effect", uuid: "Item.Unbreakable" }] }]) } } }).nodes.iw;
  it("sums the learned ranks, shows the next one and why it cannot be learned", () => {
    const c = nodeCard(node, { state: "learned", rank: 2, max: 4, canLearn: false, reason: "points", needs: [{ need: { kind: "level", min: 5 }, ok: true }] }, { name: "Mage" }, ctx);
    expect(c.now).toHaveLength(1);
    expect(c.now[0].text).toContain('+2%');
    expect(c.next.cost).toBe(1);
    expect(c.ranks.map((r) => r.on)).toEqual([true, true, false, false]);
    expect(c.why).toBe("BUXA.TreeNode.Why.points");
    expect(c.needs[0].ok).toBe(true);
    const last = nodeCard(node, { state: "learned", rank: 3, max: 4, canLearn: true, needs: [] }, { name: "Mage" }, ctx);
    expect(last.next.lines[0]).toMatchObject({ kind: "effect", uuid: "Item.Unbreakable", text: "Unbreakable" });
  });
  it("hidden nodes say nothing but their needs", () => {
    const c = nodeCard(node, { state: "hidden", needs: [{ need: { kind: "item", uuid: "Item.Heart" }, ok: false }] }, { name: "Mage" }, ctx);
    expect(c).toMatchObject({ hidden: true });
    expect(c.now).toBeUndefined();
    expect(c.needs[0].text).toContain("Heart");
  });
});

import * as E from "../src/core/trees/edit.mjs";
describe("tree editor operations (phase 3)", () => {
  let k = 0;
  const id = () => `x${++k}`;
  const base = () => readTree({ ...defaultTree("T"), nodes: { a: n({ x: 0, y: 0, start: true }), b: n({ x: 100, y: 0 }), c: n({ x: 200, y: 50 }) }, links: [{ a: "a", b: "b" }] });
  it("connect cycles one way → both ways → removed", () => {
    let t = E.connect(base(), "b", "c");
    expect(t.links.at(-1)).toEqual({ a: "b", b: "c", both: false });
    t = E.connect(t, "c", "b");
    expect(t.links.at(-1).both).toBe(true);
    t = E.connect(t, "b", "c");
    expect(t.links).toHaveLength(1);
  });
  it("move snaps; delete takes the lines; duplicate keeps inner lines with new ids", () => {
    let t = E.moveNodes(base(), ["a", "b"], 10, 13, E.GRID);
    expect([t.nodes.a.x, t.nodes.a.y, t.nodes.b.x]).toEqual([0, 22, 110]);
    const d = E.duplicate(t, ["a", "b"], id);
    expect(d.ids).toHaveLength(2);
    expect(d.tree.links.at(-1)).toMatchObject({ a: d.ids[0], b: d.ids[1] });
    expect(d.tree.nodes[d.ids[0]].start).toBe(false);
    t = E.deleteNodes(d.tree, ["b"]);
    expect(t.nodes.b).toBeUndefined();
    expect(t.links.some((l) => l.a === "b" || l.b === "b")).toBe(false);
  });
  it("ring and chain shapes, box select, line under the pointer", () => {
    const r = E.ring(base(), 6, 0, 0, 100, id);
    expect(r.ids).toHaveLength(6);
    expect(r.tree.links.filter((l) => r.ids.includes(l.a))).toHaveLength(6);
    const c = E.chain(base(), 4, 0, 300, 80, id);
    expect(c.tree.links.filter((l) => c.ids.includes(l.b))).toHaveLength(3);
    expect(E.nodesIn(base(), -10, -10, 150, 10).sort()).toEqual(["a", "b"]);
    expect(E.linkAt(base(), 50, 3, 10)).toBe(0);
    expect(E.linkAt(base(), 50, 40, 10)).toBe(-1);
  });
  it("ranks, rewards and needs", () => {
    let t = E.setRanks(base(), "a", 5);
    expect(t.nodes.a.ranks).toHaveLength(5);
    t = E.addReward(t, "a", 0, { kind: "stat", target: { kind: "attribute", key: "con", field: "value" }, mode: "percent", value: 1 });
    t = E.copyRewardsToAll(t, "a", 0);
    expect(t.nodes.a.ranks.every((r) => r.rewards.length === 1)).toBe(true);
    t = E.addNeed(t, "a", { kind: "level", min: 5 });
    t = E.patchNeed(t, "a", 0, { min: 9 });
    expect(t.nodes.a.needs).toEqual([{ kind: "level", min: 9 }]);
    expect(readTree(t).nodes.a.ranks[4].rewards[0].value).toBe(1);
  });
});
