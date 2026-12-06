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
    expect(await svc.learn("t1", hero, "a")).toEqual({ ok: true, rank: 1, free: [] });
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

import { createTreeRewards, isGranted } from "../src/services/tree-rewards.mjs";
import { statIncreases, increaseTarget } from "../src/core/trees/rewards.mjs";
describe("tree rewards (phase 4)", () => {
  const setup = () => {
    let k = 0;
    const actor = { items: [{ id: "old", uuid: "Actor.a.Item.old", flags: { buxaframework: { origin: "Item.rusty" } }, data: { name: "Rusty Sword" } }], effects: [] };
    const world = { "Item.sword": { name: "Sword" }, "Item.rusty": { name: "Rusty Sword" }, "Item.fine": { name: "Fine Sword" } };
    const docs = {
      resolve: async (u) => (world[u] ? { parent: null, toObject: () => ({ _id: "w", name: world[u].name, flags: {} }) } : null),
      items: (a) => a.items.map((i) => ({ id: i.id, uuid: i.uuid, flags: i.flags, stats: {} })),
      data: (a, id) => { const i = a.items.find((x) => x.id === id); return { _id: id, ...i.data, flags: i.flags }; },
      create: async (a, data) => data.map((d) => { const it = { id: `i${++k}`, uuid: `Actor.a.Item.i${k}`, flags: d.flags ?? {}, data: d }; a.items.push(it); return it; }),
      remove: async (a, ids) => { a.items = a.items.filter((i) => !ids.includes(i.id)); },
      markEffect: async (a, id, flags) => { a.effects.find((e) => e.id === id).flags = flags; },
      removeEffect: async (a, id) => { a.effects = a.effects.filter((e) => e.id !== id); }
    };
    const skills = { teach: async (a, uuid, o) => (uuid === "Item.known" ? { ok: false, reason: "known" } : { ok: true, ids: (await docs.create(a, [{ name: uuid, flags: { buxaframework: o.extra } }])).map((x) => x.id) }) };
    const effects = { dropCondition: async (a, uuid) => {
      const had = a.effects.find((e) => e.uuid === uuid);
      if (had) return { ok: true, id: had.id, action: "update" };
      const id = `e${++k}`; a.effects.push({ id, uuid }); return { ok: true, id, action: "create" };
    } };
    return { actor, svc: createTreeRewards({ moduleId: "buxaframework", docs, skills, effects }) };
  };
  const ctx = { treeId: "t", nodeId: "n", rank: 1 };
  it("items and skills come marked granted; effects are applied and marked; refunds undo them", async () => {
    const { actor, svc } = setup();
    const a = await svc.apply(actor, { kind: "item", uuid: "Item.sword" }, ctx);
    expect(actor.items.at(-1).flags.buxaframework).toMatchObject({ granted: { tree: "t", node: "n", rank: 1 }, origin: "Item.sword" });
    const s = await svc.apply(actor, { kind: "skill", uuid: "Item.fireball" }, ctx);
    expect(await svc.apply(actor, { kind: "skill", uuid: "Item.known" }, ctx)).toBeNull();
    const e = await svc.apply(actor, { kind: "effect", uuid: "Item.aura" }, ctx);
    expect(actor.effects[0].flags.granted.node).toBe("n");
    expect(await svc.apply(actor, { kind: "item", uuid: "Item.nope" }, ctx)).toMatchObject({ ok: false, reason: "reward-missing" });
    for (const r of [e, s, a]) await svc.undo(actor, r);
    expect(actor.items.map((i) => i.id)).toEqual(["old"]);
    expect(actor.effects).toEqual([]);
  });
  it("an effect reward on an effect the character already had is not marked and survives the refund", async () => {
    const { actor, svc } = setup();
    actor.effects.push({ id: "mine", uuid: "Item.aura" });
    const e = await svc.apply(actor, { kind: "effect", uuid: "Item.aura" }, ctx);
    expect(e).toBeNull();
    expect(actor.effects[0].flags).toBeUndefined();
    await svc.undo(actor, e);
    expect(actor.effects.map((x) => x.id)).toEqual(["mine"]);
  });
  it("exchange takes the old item and gives the new one; refund brings the old one back; it needs the old one", async () => {
    const { actor, svc } = setup();
    const r = await svc.apply(actor, { kind: "exchange", uuid: "Item.rusty", to: "Item.fine" }, ctx);
    expect(actor.items.map((i) => i.data.name)).toEqual(["Fine Sword"]);
    await svc.undo(actor, r);
    expect(actor.items.map((i) => i.data.name)).toEqual(["Rusty Sword"]);
    expect(await svc.apply(actor, { kind: "upgrade", uuid: "Item.sword", to: "Item.fine" }, ctx)).toMatchObject({ ok: false, reason: "needs-item" });
    const rm = await svc.apply(actor, { kind: "remove", uuid: "Item.rusty" }, ctx);
    expect(actor.items).toHaveLength(0);
    await svc.undo(actor, rm);
    expect(actor.items).toHaveLength(1);
    expect(isGranted({ flags: { buxaframework: { granted: {} } } })).toBe(true);
  });
  it("stats count live from learned ranks, mapped to Buxa's increase targets", () => {
    const t = readTree({ ...defaultTree("T"), nodes: { iw: n({ start: true, label: "Iron Will", ranks: [1, 2, 3].map(() => ({ cost: 1, rewards: [{ kind: "stat", target: { kind: "resource", key: "hp", field: "max" }, mode: "percent", value: 1 }] })) }), dr: n({ ranks: [{ cost: 1, rewards: [{ kind: "stat", target: { kind: "other", key: "damageReduction", field: "value" }, mode: "flat", value: 2 }] }] }) } });
    const inc = statIncreases(t, { ranks: { iw: 2, dr: 1 } });
    expect(inc.map((x) => [x.inc.target.kind, x.inc.target.key, x.inc.mode, x.inc.value])).toEqual([["resource", "hp", "percent", 1], ["resource", "hp", "percent", 1], ["stat", "damageReduction", "flat", 2]]);
    expect(increaseTarget({ kind: "attribute", key: "con", field: "mod" })).toEqual({ kind: "attribute", key: "con", field: "mod" });
  });
});

describe("skill tree bug hunt (2026-11-15)", () => {
  const world = (progress = "individual") => {
    const flags = { buxaframework: { tree: { ...defaultTree("Mage"), progress, assigned: ["hero", "pal"], earn: { levels: { on: false, every: 1, points: 1 }, gm: true, item: { on: false, uuids: [] } },
      nodes: { s: n({ start: true, ranks: [{ cost: 1, rewards: [{ kind: "item", uuid: "Item.sword" }] }] }), a: n({ ranks: [{ cost: 2, rewards: [] }] }) }, links: [{ a: "s", b: "a" }] } } };
    const doc = { id: "t1", _source: { flags } };
    const actors = { hero: { id: "hero", uuid: "Actor.hero", _source: { flags: { buxaframework: { trees: { schemaVersion: 1, by: { t1: { schemaVersion: 1, gm: 5, item: 0, ranks: {}, ledger: [] } } } } } } }, pal: { id: "pal", uuid: "Actor.pal", _source: { flags: {} } } };
    const write = (target, key, produce) => { const f = (target._source.flags.buxaframework ??= {}); f[key] = produce(f[key]); return { ok: true }; };
    const given = { hero: [], pal: [] };
    const rewards = { apply: async (actor, r) => { await new Promise((ok) => setTimeout(ok, 5)); given[actor.id].push(r.uuid); return { made: r.uuid }; }, undo: async (actor, rec) => { given[actor.id].splice(given[actor.id].indexOf(rec.made), 1); } };
    const svc = createTrees({ gateway: { updateFlag: async (t, k, p) => write(t, k, p) }, docs: { all: () => [doc], create: async () => null, remove: async () => {}, actor: (id) => actors[id] }, levelOf: () => 1, isGM: () => true, rewards });
    if (progress === "shared") flags.buxaframework.shared = { schemaVersion: 1, gm: 5, item: 0, ranks: {}, ledger: [] };
    return { svc, actors, given, doc, flags };
  };
  it("two quick learns do not learn twice", async () => {
    const { svc, actors, given } = world();
    const [a, b] = await Promise.all([svc.learn("t1", actors.hero, "s"), svc.learn("t1", actors.hero, "s")]);
    expect([a.ok, b.ok]).toEqual([true, false]);
    expect(given.hero).toEqual(["Item.sword"]);
  });
  it("a cost changed later does not give or take points (the ledger keeps what was paid)", async () => {
    const { svc, actors, flags } = world();
    await svc.learn("t1", actors.hero, "s");
    flags.buxaframework.tree.nodes.s.ranks[0].cost = 4;
    expect(svc.view("t1", actors.hero).points.left).toBe(4);
  });
  it("shared trees: a refund undoes on the character who got the reward", async () => {
    const { svc, actors, given } = world("shared");
    await svc.learn("t1", actors.hero, "s");
    expect(given.hero).toEqual(["Item.sword"]);
    await svc.refund("t1", actors.pal, "s");
    expect(given.hero).toEqual([]);
  });
  it("removed nodes: who learned them, and refunding them gives points back", async () => {
    const { svc, actors, given, flags } = world();
    await svc.learn("t1", actors.hero, "s");
    const next = { ...flags.buxaframework.tree, nodes: { a: flags.buxaframework.tree.nodes.a } };
    expect(svc.orphans("t1", next)).toEqual([{ name: "Mage", nodes: 1 }]);
    flags.buxaframework.tree = next;
    await svc.refundRemoved("t1");
    expect(given.hero).toEqual([]);
    expect(svc.view("t1", actors.hero).points.left).toBe(5);
  });
});

import { pathTo } from "../src/core/trees/progress.mjs";
describe("board 60 A: or links and path planning", () => {
  const t = readTree({ ...defaultTree("T"),
    nodes: { s: n({ start: true }), a: n(), p: n(), q: n(), x: n({ ranks: [{ cost: 3, rewards: [] }] }), y: n(), z: n() },
    links: [{ a: "s", b: "a" }, { a: "a", b: "p" }, { a: "a", b: "q" }, { a: "p", b: "q", or: true }, { a: "s", b: "x" }, { a: "x", b: "z" }, { a: "a", b: "y" }, { a: "y", b: "z" }] });
  it("or links lock the other choice and are not paths", () => {
    let p = withRank(withRank(emptyProgress(), "s"), "a");
    expect(nodeState(t, p, "q", ctx()).state).toBe("can");
    p = withRank(p, "p");
    expect(nodeState(t, p, "q", ctx())).toMatchObject({ state: "locked", reason: "excluded", excludedBy: "p" });
    expect(t.links.find((l) => l.or)).toEqual({ a: "p", b: "q", both: false, or: true });
    expect(E.connect(t, "p", "q", "or").links.some((l) => l.or)).toBe(false);
    expect(E.connect(t, "s", "y", "both").links.at(-1)).toEqual({ a: "s", b: "y", both: true });
  });
  it("the cheapest path to a far node, in learning order", () => {
    const p = emptyProgress();
    expect(pathTo(t, p, "z")).toEqual({ ids: ["s", "a", "y", "z"], cost: 4 });
    expect(pathTo(t, withRank(p, "s"), "z").ids).toEqual(["a", "y", "z"]);
    const chose = withRank(withRank(withRank(p, "s"), "a"), "p");
    expect(pathTo(t, chose, "q")).toBeNull();
  });
  it("copies keep the line type; a new type changes a line, the same type removes it", () => {
    const d = E.duplicate(t, ["p", "q"], (() => { let i = 0; return () => `n${i++}`; })());
    expect(d.tree.links.at(-1)).toEqual({ a: "n0", b: "n1", both: false, or: true });
    const both = E.connect(t, "a", "p", "both");
    expect(both.links.find((l) => l.a === "a" && l.b === "p").both).toBe(true);
    expect(E.connect(both, "a", "p", "both").links.some((l) => l.a === "a" && l.b === "p")).toBe(false);
    expect(readTree({ ...t, bg: "art.webp", flow: false })).toMatchObject({ bg: "art.webp", flow: false });
  });
});

import { currencyPoints, spentIn, capstonesReady } from "../src/core/trees/progress.mjs";
describe("board 60 B: needs, point types, capstones, unlock, reset", () => {
  const tree = readTree({ ...defaultTree("Pyro"),
    currencies: [{ id: "ess", name: "Demon Essence", levels: { on: true, every: 5, points: 1 }, items: ["Item.heart"] }, { id: "bad id" }],
    groups: [{ id: "g", x: 0, y: 0, w: 300, h: 300, name: "Pyromancy", capstone: "cap" }],
    nodes: {
      s: n({ x: 10, y: 10, start: true }), a: n({ x: 100, y: 10, ranks: [{ cost: 2, cur: "ess", rewards: [] }] }), cap: n({ x: 200, y: 200 }),
      far: n({ x: 900, y: 900, needs: [{ kind: "attribute", key: "int", min: 15 }, { kind: "class", names: ["Wizard", "sorcerer"] }, { kind: "spent", min: 3, groupId: "g" }, { kind: "node", treeId: "", nodeId: "a" }] })
    },
    links: [{ a: "s", b: "a" }, { a: "s", b: "far" }, { a: "a", b: "cap" }] });
  it("reads currencies, rank currencies, capstones and new needs", () => {
    expect(tree.currencies.map((c) => c.id)).toEqual(["ess"]);
    expect(tree.nodes.a.ranks[0].cur).toBe("ess");
    expect(tree.groups[0].capstone).toBe("cap");
    expect(tree.nodes.far.needs[1].names).toEqual(["wizard", "sorcerer"]);
  });
  it("currency points, spent per group, needs and capstones", () => {
    let p = withRank(emptyProgress(), "s", [], { cost: 1, cur: "" });
    const c = (o = {}) => ctx({ curLeft: currencyPoints(tree, p, 10) && { ess: currencyPoints(tree, p, 10).ess.left }, attr: () => 16, hasClass: (x) => x === "sorcerer", ...o });
    expect(currencyPoints(tree, p, 10).ess).toEqual({ earned: 2, spent: 0, left: 2 });
    expect(nodeState(tree, p, "a", c()).canLearn).toBe(true);
    expect(nodeState(tree, p, "a", c({ curLeft: { ess: 1 } })).reason).toBe("points");
    expect(nodeState(tree, p, "cap", c())).toMatchObject({ state: "locked", reason: "capstone", capstoneOf: "g" });
    expect(capstonesReady(tree, p)).toEqual([]);
    p = withRank(p, "a", [], { cost: 2, cur: "ess" });
    expect(currencyPoints(tree, p, 10).ess.left).toBe(0);
    expect(spentIn(tree, p, "g")).toBe(3);
    expect(capstonesReady(tree, p)).toEqual(["cap"]);
    expect(nodeState(tree, p, "far", c()).needs.every((x) => x.ok)).toBe(true);
    expect(nodeState(tree, p, "far", c({ attr: () => 10 })).reason).toBe("needs");
    p = withRank(p, "cap", [], { cost: 0 });
    expect(canRefund(tree, p, "cap").reason).toBe("capstone");
  });
  it("service: free capstone, refund takes it back, tree reward unlocks, reset gives every point back", async () => {
    const flags = { buxaframework: { tree: { ...tree, assigned: ["hero"], nodes: { ...tree.nodes, a: { ...tree.nodes.a, ranks: [{ cost: 1, rewards: [{ kind: "tree", treeId: "t2" }] }] } } } } };
    const doc = { id: "t1", _source: { flags } };
    const doc2 = { id: "t2", _source: { flags: { buxaframework: { tree: { ...defaultTree("Archmage"), nodes: { x: n({ start: true }) } } } } } };
    const hero = { id: "hero", _source: { flags: {} } };
    const write = (target, key, produce) => { const f = (target._source.flags.buxaframework ??= {}); f[key] = produce(f[key]); return { ok: true }; };
    const svc = createTrees({ gateway: { updateFlag: async (t, k, p) => write(t, k, p) }, docs: { all: () => [doc, doc2], create: async () => null, remove: async () => {}, actor: () => hero }, levelOf: () => 10, isGM: () => true, rewards: { apply: async () => null, undo: async () => {} } });
    await svc.learn("t1", hero, "s");
    expect(svc.treesOf(hero).map((t) => t.id)).toEqual(["t1"]);
    const r = await svc.learn("t1", hero, "a");
    expect(r.free).toEqual(["cap"]);
    expect(svc.treesOf(hero).map((t) => t.id)).toEqual(["t1", "t2"]);
    await svc.refund("t1", hero, "a");
    expect(svc.view("t1", hero).prog.ranks).toEqual({ s: 1 });
    expect(svc.treesOf(hero).map((t) => t.id)).toEqual(["t1"]);
    await svc.givePoints("t1", hero, 2, "ess");
    expect(svc.view("t1", hero).currencies.ess.left).toBe(4);
    await svc.itemPoint("t1", hero, "Item.heart");
    expect(svc.view("t1", hero).currencies.ess.left).toBe(5);
    await svc.learn("t1", hero, "a");
    expect((await svc.reset("t1", hero, { byGM: false })).reason).toBe("not-allowed");
    expect(await svc.reset("t1", hero, { byGM: false, viaItem: true })).toMatchObject({ ok: true });
    const after = svc.view("t1", hero);
    expect(after.prog.ranks).toEqual({}); expect(after.points.left).toBe(10); expect(after.currencies.ess.left).toBe(5);
    expect(svc.treesOf(hero).map((t) => t.id)).toEqual(["t1"]);
    expect(svc.treesToUnlock(hero, ["Item.x"])).toEqual([]);
  });
});

import { createTreeBuilds } from "../src/services/tree-builds.mjs";
describe("board 60 C: builds", () => {
  const setup = (price = { on: true, swap: "free" }) => {
    const tree = { ...defaultTree("Mage"), assigned: ["hero"], builds: price,
      nodes: { s: n({ start: true }), a: n(), b: n() }, links: [{ a: "s", b: "a" }, { a: "s", b: "b" }] };
    const doc = { id: "t1", _source: { flags: { buxaframework: { tree } } } };
    const hero = { id: "hero", uuid: "Actor.hero", _source: { flags: {} } };
    const write = (target, key, produce) => { const f = (target._source.flags.buxaframework ??= {}); f[key] = produce(f[key]); return { ok: true }; };
    const applied = [];
    const trees = createTrees({ gateway: { updateFlag: async (t, k, p) => write(t, k, p) }, docs: { all: () => [doc], create: async () => null, remove: async () => {}, actor: () => hero }, levelOf: () => 3, isGM: () => false,
      rewards: { apply: async (_a, r) => { applied.push(r.uuid); return { made: r.uuid }; }, undo: async (_a, rec) => { applied.splice(applied.indexOf(rec.made), 1); } } });
    let fight = false;
    let tomes = 1;
    const builds = createTreeBuilds({ trees, inCombat: () => fight, takeItem: async () => (tomes > 0 ? (tomes--, true) : false) });
    return { trees, builds, hero, setFight: (v) => { fight = v; } };
  };
  it("saves, swaps (reset + learn in order) and keeps the build it leaves", async () => {
    const { trees, builds, hero } = setup();
    await trees.learn("t1", hero, "s"); await trees.learn("t1", hero, "a");
    await builds.save("t1", hero, -1, "Fire");
    await trees.reset("t1", hero, { viaBuild: true });
    await trees.learn("t1", hero, "s"); await trees.learn("t1", hero, "b");
    await builds.save("t1", hero, -1, "Ice");
    expect(builds.of("t1", hero).list.map((b) => [b.name, b.size, b.active])).toEqual([["Fire", 2, false], ["Ice", 2, true]]);
    expect(await builds.swap("t1", hero, 0)).toEqual({ ok: true, learned: 2, of: 2 });
    expect(trees.view("t1", hero).prog.ranks).toEqual({ s: 1, a: 1 });
    expect(trees.view("t1", hero).points.left).toBe(1);
    expect((await builds.swap("t1", hero, 0)).reason).toBe("same-build");
    await builds.swap("t1", hero, 1);
    expect(trees.view("t1", hero).prog.ranks).toEqual({ s: 1, b: 1 });
    await builds.rename("t1", hero, 1, "Frost");
    await builds.remove("t1", hero, 0);
    expect(builds.of("t1", hero).list).toEqual([{ name: "Frost", size: 2, active: true }]);
  });
  it("the price: out of combat only, or an item used up", async () => {
    let w = setup({ on: true, swap: "peace" });
    await w.builds.save("t1", w.hero, -1, "Empty");
    await w.trees.learn("t1", w.hero, "s");
    await w.builds.save("t1", w.hero, -1, "Start");
    w.setFight(true);
    expect((await w.builds.swap("t1", w.hero, 0)).reason).toBe("in-combat");
    expect((await w.builds.swap("t1", w.hero, 0, { byGM: true })).ok).toBe(true);
    w = setup({ on: true, swap: "item", items: ["Item.tome"] });
    await w.builds.save("t1", w.hero, -1, "A");
    await w.trees.learn("t1", w.hero, "s");
    await w.builds.save("t1", w.hero, -1, "B");
    expect((await w.builds.swap("t1", w.hero, 0)).ok).toBe(true);
    expect((await w.builds.swap("t1", w.hero, 1)).reason).toBe("swap-item");
  });
});

describe("board 60 D: history, GM ranks, suggestions", () => {
  const setup = (progress = "individual") => {
    const tree = { ...defaultTree("Mage"), progress, assigned: ["hero", "pal"], nodes: { s: n({ start: true }), a: n({ ranks: [{ cost: 1, rewards: [] }, { cost: 1, rewards: [] }] }) }, links: [{ a: "s", b: "a" }] };
    const doc = { id: "t1", _source: { flags: { buxaframework: { tree } } } };
    const actors = { hero: { id: "hero", uuid: "Actor.hero", _source: { flags: {} } }, pal: { id: "pal", uuid: "Actor.pal", _source: { flags: {} } } };
    const write = (target, key, produce) => { const f = (target._source.flags.buxaframework ??= {}); f[key] = produce(f[key]); return { ok: true }; };
    let clock = 0;
    const trees = createTrees({ gateway: { updateFlag: async (t, k, p) => write(t, k, p) }, docs: { all: () => [doc], create: async () => null, remove: async () => {}, actor: (id) => actors[id] }, levelOf: () => 3, isGM: () => true, now: () => ++clock });
    return { trees, actors };
  };
  it("logs learns, refunds, gifts and resets; the GM gives and takes ranks for free", async () => {
    const { trees, actors: { hero, pal } } = setup();
    await trees.learn("t1", hero, "s");
    await trees.givePoints("t1", pal, 2);
    await trees.gmRank("t1", pal, "a", true);
    expect(trees.view("t1", pal)).toMatchObject({ prog: { ranks: { a: 1 } }, points: { left: 5 } });
    await trees.gmRank("t1", pal, "a", false);
    await trees.refund("t1", hero, "s");
    expect(trees.historyOf("t1")[0]).toMatchObject({ k: "refund", a: "hero", node: "s" });
    expect(trees.historyOf("t1").map((e) => e.k).sort()).toEqual(["give", "gmrank", "gmtake", "learn", "refund"]);
  });
  it("shared trees: suggestions toggle per character and clear once learned", async () => {
    const { trees, actors: { hero, pal } } = setup("shared");
    await trees.suggest("t1", hero, "s"); await trees.suggest("t1", pal, "s");
    expect(trees.view("t1", hero).prog.votes).toEqual({ s: ["hero", "pal"] });
    await trees.suggest("t1", pal, "s");
    expect(trees.view("t1", hero).prog.votes).toEqual({ s: ["hero"] });
    await trees.learn("t1", pal, "s");
    expect(trees.view("t1", hero).prog.votes).toEqual({});
  });
});

import { historyLine } from "../src/ui/trees/tree-history.mjs";
describe("board 60 D: history lines", () => {
  const ctx = { format: (k, d) => `${k.split(".").pop()}:${Object.values(d).join("|")}`, actorName: (id) => ({ hero: "Aria" })[id] ?? null, nodeName: () => "Iron Will", curName: () => "Essence", time: () => "21:04" };
  it("says who did what", () => {
    expect(historyLine({ t: 1, k: "learn", a: "hero", node: "iw", rank: 3 }, ctx)).toEqual({ time: "21:04", text: "learnRank:Aria|Iron Will|3", kind: "learn" });
    expect(historyLine({ t: 1, k: "give", a: "hero", n: -2, cur: "ess" }, ctx).text).toBe("take:Aria|2|Essence");
    expect(historyLine({ t: 1, k: "reset", a: "ghost" }, ctx).text).toBe("reset:?");
  });
});

import { exportTree, importTree, readTemplates, templateOf, clipOf, pasteClip } from "../src/core/trees/share.mjs";
describe("board 60 E: export / import, templates, copy / paste", () => {
  const src = readTree({ ...defaultTree("Pyro"), assigned: ["hero"], bg: "art/pyro.webp",
    nodes: { s: n({ start: true, label: "Spark" }), a: n({ x: 100, needs: [{ kind: "node", treeId: "", nodeId: "s" }] }), b: n({ x: 200 }) },
    links: [{ a: "s", b: "a" }, { a: "a", b: "b", or: true }] });
  it("a tree survives the file and never carries who has it", () => {
    const back = importTree(JSON.stringify(exportTree(src)));
    expect(back.ok).toBe(true);
    expect(back.tree).toEqual({ ...src, assigned: [] });
    expect(importTree("{oops").reason).toBe("not-json");
    expect(importTree(JSON.stringify({ format: "other" })).reason).toBe("not-a-tree");
  });
  it("templates keep a node's ranks and look, not its place", () => {
    const t = templateOf({ ...src.nodes.a, label: "+1% HP" }, "t1", "");
    expect(t).toMatchObject({ id: "t1", name: "+1% HP" });
    expect(t.node.x).toBeUndefined();
    const list = readTemplates({ schemaVersion: 1, list: [t, { id: 5 }] }).list;
    expect(list).toHaveLength(1);
    expect(list[0].node.needs).toHaveLength(1);
  });
  it("paste keeps lines and inner node needs, with new ids, into another tree", () => {
    let i = 0;
    const other = readTree({ ...defaultTree("Other"), nodes: { z: n({ start: true }) } });
    const r = pasteClip(other, clipOf(src, ["s", "a", "b"]), () => `p${i++}`, { at: [500, 500] });
    expect(r.ids).toEqual(["p0", "p1", "p2"]);
    expect(r.tree.nodes.p0).toMatchObject({ x: 500, y: 500, start: false, label: "Spark" });
    expect(r.tree.nodes.p1.needs[0].nodeId).toBe("p0");
    expect(r.tree.links).toEqual([{ a: "p0", b: "p1", both: false }, { a: "p1", b: "p2", both: false, or: true }]);
  });
});

describe("board 61: line menu", () => {
  const t = readTree({ ...defaultTree("T"), nodes: { a: n({ start: true }), b: n() }, links: [{ a: "a", b: "b" }] });
  it("sets a line's type and flips it", () => {
    expect(E.setLinkType(t, 0, "or").links[0]).toEqual({ a: "a", b: "b", both: false, or: true });
    expect(E.setLinkType(t, 0, "both").links[0]).toEqual({ a: "a", b: "b", both: true });
    expect(E.flipLink(t, 0).links[0]).toEqual({ a: "b", b: "a", both: false });
    expect(E.modeOfLink(t.links[0])).toBe("to");
    expect(E.setLinkType(t, 5, "or")).toBe(t);
  });
});

describe("board 62: things dragged in", () => {
  it("a skill, an item and an effect become finished nodes; a drop on a node adds a reward", () => {
    expect([E.rewardKindOf("magic"), E.rewardKindOf("passive"), E.rewardKindOf("effect"), E.rewardKindOf("item"), E.rewardKindOf(undefined)]).toEqual(["skill", "skill", "effect", "item", "item"]);
    const fire = E.nodeFromThing("f", 110, 220, { uuid: "Item.fire", name: "Fireball", img: "fire.webp", rarity: "rare", kind: "magic" });
    expect(fire).toMatchObject({ id: "f", x: 110, y: 220, label: "Fireball", img: "fire.webp", rarity: "rare", size: "sm", ranks: [{ cost: 1, rewards: [{ kind: "skill", uuid: "Item.fire" }] }] });
    expect(E.nodeFromThing("l", 0, 0, { uuid: "Item.l", name: "Bolt", rarity: "legendary", kind: "item" }).size).toBe("lg");
    expect(E.nodeFromThing("x", 0, 0, { uuid: "Item.x", name: "X", rarity: "bogus", kind: "effect" })).toMatchObject({ rarity: "common", ranks: [{ rewards: [{ kind: "effect" }] }] });
    const t = E.addNode(readTree(defaultTree("T")), fire);
    const two = E.addThing(t, "f", 5, { uuid: "Item.cold", kind: "item" });
    expect(two.nodes.f.ranks[0].rewards).toEqual([{ kind: "skill", uuid: "Item.fire" }, { kind: "item", uuid: "Item.cold" }]);
    expect(readTree({ ...two, schemaVersion: 1 }).nodes.f.ranks[0].rewards).toHaveLength(2);
  });
});

import { tabView } from "../src/ui/trees/tab-context.mjs";
import { starterTree } from "../src/core/trees/starters.mjs";
describe("board 63: sidebar tab", () => {
  const L = (k) => k;
  const F = (k, d) => `${k}:${JSON.stringify(d)}`;
  it("starts when empty; cards say who has points; search filters", () => {
    expect(tabView({ trees: [], people: () => [], L, F })).toMatchObject({ empty: true, cards: [] });
    expect(tabView({ trees: [], people: () => [], L, F }).starters.map((s) => s.id)).toEqual(["blank", "class", "web", "import"]);
    const trees = [{ id: "m", tree: { ...defaultTree("Mage") } }, { id: "p", tree: { ...defaultTree("Banner"), progress: "shared" } }];
    const people = (t) => (t.id === "m" ? [{ id: "a", name: "Aria", img: "", left: 3 }, { id: "b", name: "Borin", img: "", left: 0 }] : [{ id: "a", name: "Aria", img: "", left: 2 }]);
    const v = tabView({ trees, people, L, F });
    expect(v.cards[0]).toMatchObject({ ready: true, status: 'BUXA.TreeTab.WithPoints:{"n":1}' });
    expect(v.cards[0].people.map((p) => p.badge)).toEqual(["3", ""]);
    expect(v.cards[1]).toMatchObject({ ready: true, status: 'BUXA.TreeTab.PartyPoints:{"n":2}' });
    expect(v.cards[1].people[0].badge).toBe("");
    expect(tabView({ trees, people, query: "ban", L, F }).cards.map((c) => c.id)).toEqual(["p"]);
    expect(tabView({ trees, people, query: "zzz", L, F }).none).toBe(true);
  });
  it("starter shapes are valid trees", () => {
    let i = 0;
    const cls = readTree(starterTree("class", "C", () => `n${i++}`));
    expect(Object.keys(cls.nodes)).toHaveLength(19);
    expect(cls.groups.every((g) => g.capstone)).toBe(true);
    expect(Object.values(cls.nodes).filter((n) => n.start)).toHaveLength(1);
    const web = readTree(starterTree("web", "W", () => `w${i++}`));
    expect(Object.keys(web.nodes)).toHaveLength(31);
    expect(treeProblems(web)).toEqual([]);
  });
});
