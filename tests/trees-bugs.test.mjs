import { describe, it, expect } from "vitest";
import { defaultTree, readTree } from "../src/core/trees/tree.mjs";
import { emptyProgress, readProgress, withRank, canRefund, spentPoints, pointsOf, pathTo } from "../src/core/trees/progress.mjs";
import { clipOf, pasteClip, importTree } from "../src/core/trees/share.mjs";
import { createTrees } from "../src/services/trees.mjs";
import { createTreeBuilds } from "../src/services/tree-builds.mjs";

// Bug hunt (2026-11-15): each test failed before its fix.
const n = (o = {}) => ({ x: 0, y: 0, ranks: [{ cost: 1, rewards: [] }], ...o });
const mk = (nodes, links, extra = {}) => readTree({ ...defaultTree("Mage"), nodes, links, ...extra });
const learnAll = (ids, extra = {}) => ids.reduce((p, id) => withRank(p, id, [], { cost: 1, cur: "", ...(extra[id] ?? {}) }), emptyProgress());
const tick = () => new Promise((r) => setTimeout(r, 0));

// A group {a, b} (frame at 0..100) whose capstone is c; c leads to d.
const capTree = () => mk({ s: n({ start: true, x: 500 }), a: n({ x: 10, y: 10 }), b: n({ x: 20, y: 20 }), c: n({ x: 50, y: 50, ranks: [{ cost: 1, rewards: [] }, { cost: 2, rewards: [] }] }), d: n({ x: 300 }) },
  [{ a: "s", b: "a" }, { a: "s", b: "b" }, { a: "c", b: "d" }], { groups: [{ id: "g", x: 0, y: 0, w: 100, h: 100, capstone: "c" }] });

describe("tree core: refund checks", () => {
  it("a node reached only through a capstone blocks refunding a group member (the capstone goes too)", () => {
    const tree = capTree();
    const prog = learnAll(["s", "a", "b", "c", "d"], { c: { cost: 0, free: true } });
    expect(canRefund(tree, prog, "a")).toEqual({ ok: false, reason: "needed" });
  });
  it("a node the GM gave off any path does not block every other refund", () => {
    const tree = mk({ s: n({ start: true }), a: n(), x: n() }, [{ a: "s", b: "a" }]);
    const prog = learnAll(["s", "a", "x"], { x: { cost: 0, free: true } });
    expect(canRefund(tree, prog, "a").ok).toBe(true);
  });
  it("a learned node whose 'node' need is the refunded node blocks the refund", () => {
    const tree = mk({ s: n({ start: true }), a: n(), b: n({ needs: [{ kind: "node", treeId: "", nodeId: "a" }] }) }, [{ a: "s", b: "a" }, { a: "s", b: "b" }]);
    expect(canRefund(tree, learnAll(["s", "a", "b"]), "a")).toEqual({ ok: false, reason: "needed" });
  });
  it("a learned node whose 'points spent' need would fail blocks the refund", () => {
    const tree = mk({ s: n({ start: true }), a: n(), b: n({ needs: [{ kind: "spent", min: 3, groupId: "" }] }) }, [{ a: "s", b: "a" }, { a: "s", b: "b" }]);
    expect(canRefund(tree, learnAll(["s", "a", "b"]), "a").ok).toBe(false);
  });
});

describe("tree core: points and reading", () => {
  it("a doubled or stale ledger entry never counts twice; an entry with no cost counts today's cost of its own rank", () => {
    const tree = mk({ s: n({ start: true, ranks: [{ cost: 1, rewards: [] }, { cost: 5, rewards: [] }] }) }, []);
    const doubled = { ...emptyProgress(), ranks: { s: 1 }, ledger: [{ node: "s", rank: 1, did: [], cost: 1 }, { node: "s", rank: 1, did: [], cost: 1 }, { node: "s", rank: 2, did: [], cost: 5 }] };
    expect(spentPoints(tree, doubled)).toBe(1);
    const old = { ...emptyProgress(), ranks: { s: 2 }, ledger: [{ node: "s", rank: 1, did: [] }, { node: "s", rank: 2, did: [], cost: 5 }] };
    expect(spentPoints(tree, old)).toBe(6);
  });
  it("ids that every object already has (toString, __proto__) are never node ids, link ends or capstones", () => {
    const flag = JSON.parse(`{"__proto__":{"x":0,"y":0,"start":true},"constructor":{"x":0,"y":0},"s":{"x":0,"y":0,"start":true}}`);
    const tree = mk(flag, [{ a: "toString", b: "s" }, { a: "s", b: "valueOf" }], { groups: [{ id: "g", x: 0, y: 0, w: 99, h: 99, capstone: "toString" }] });
    expect(Object.keys(tree.nodes)).toEqual(["s"]);
    expect(Object.getPrototypeOf(tree.nodes)).toBe(Object.prototype);
    expect(tree.links).toEqual([]);
    expect(tree.groups[0].capstone).toBe("");
    expect(() => pointsOf(tree, emptyProgress(), 1)).not.toThrow();
  });
  it("an imported tree with a toString link does not break planning or learning", () => {
    const r = importTree(JSON.stringify({ format: "buxa-skill-tree", tree: { nodes: { s: n({ start: true }) }, links: [{ a: "toString", b: "s" }] } }));
    expect(r.ok).toBe(true);
    expect(r.tree.links).toEqual([]);
  });
  it("pasting into another tree keeps 'node' needs that point outside the clip on the tree they came from", () => {
    const src = mk({ s: n({ start: true }), a: n({ needs: [{ kind: "node", treeId: "", nodeId: "s" }] }) }, []);
    const clip = { ...clipOf(src, ["a"]), from: "T1" };
    let i = 0;
    const { tree, ids } = pasteClip(mk({}, []), clip, () => `new${++i}`, { at: [0, 0] });
    expect(tree.nodes[ids[0]].needs).toEqual([{ kind: "node", treeId: "T1", nodeId: "s" }]);
  });
});

// A service world with a slow gateway (a tick before each write) so overlapping calls really overlap.
function world({ progress = "individual", tree = {}, isGM = false, failWrite = () => false, apply = null, points = 5 } = {}) {
  const base = { ...defaultTree("Mage"), progress, assigned: ["hero", "pal"], earn: { levels: { on: true, every: 1, points }, gm: true, item: { on: false, uuids: [] } },
    nodes: { s: n({ start: true }), a: n({ ranks: [{ cost: 1, rewards: [{ kind: "item", uuid: "Item.a1" }, { kind: "item", uuid: "Item.a2" }] }] }) }, links: [{ a: "s", b: "a" }], ...tree };
  const doc = { id: "t1", _source: { flags: { buxaframework: { tree: base } } } };
  const mkA = (id) => ({ id, uuid: `Actor.${id}`, name: id, _source: { flags: {} } });
  const actors = Object.fromEntries(["hero", "pal", "rogue"].map((id) => [id, mkA(id)]));
  const writes = [];
  const gateway = { updateFlag: async (target, key, produce, o) => {
    await tick();
    if (failWrite(o?.context?.action, key)) return { ok: false, reason: "failed" };
    const f = (target._source.flags.buxaframework ??= {});
    f[key] = produce(f[key]);
    writes.push(o?.context?.action);
    return { ok: true };
  } };
  const items = [];
  const give = async (actor, r) => { items.push(`${actor.id}:${r.uuid}`); return { made: `${actor.id}:${r.uuid}` }; };
  const rewards = { apply: apply ? (actor, r) => apply(actor, r, give) : give, undo: async (_a, rec) => { const i = items.indexOf(rec.made); if (i >= 0) items.splice(i, 1); } };
  const svc = createTrees({ gateway, rewards, isGM: () => isGM, levelOf: () => 1,
    docs: { all: () => [doc], create: async () => null, remove: async () => {}, actor: (id) => actors[id] ?? null, actors: () => Object.values(actors) } });
  return { svc, actors, items, doc, writes, gateway };
}

describe("trees service: bug hunt", () => {
  it("shared tree: two characters learning at once cannot spend the same point twice", async () => {
    const w = world({ progress: "shared", points: 1 });
    const [r1, r2] = await Promise.all([w.svc.learn("t1", w.actors.hero, "s"), w.svc.learn("t1", w.actors.pal, "s")]);
    expect([r1.ok, r2.ok].filter(Boolean).length).toBe(1);
    expect(w.svc.view("t1", w.actors.hero).prog.ranks).toEqual({ s: 1 });
    expect(w.svc.view("t1", w.actors.hero).points.left).toBe(0);
  });
  it("a reward that throws undoes the rewards before it and learns nothing", async () => {
    let calls = 0;
    const w = world({ apply: async (actor, r, give) => { if (++calls === 2) throw new Error("boom"); return give(actor, r); } });
    await w.svc.learn("t1", w.actors.hero, "s");
    const r = await w.svc.learn("t1", w.actors.hero, "a").catch((e) => ({ thrown: e.message }));
    expect(r.ok).toBe(false);
    expect(w.items).toEqual([]);
    expect(w.svc.view("t1", w.actors.hero).prog.ranks).toEqual({ s: 1 });
  });
  it("a progress write that throws undoes the rewards", async () => {
    const w = world();
    await w.svc.learn("t1", w.actors.hero, "s");
    const orig = w.gateway.updateFlag;
    w.gateway.updateFlag = async () => { throw new Error("offline"); };
    const r = await w.svc.learn("t1", w.actors.hero, "a").catch(() => ({ thrown: true }));
    w.gateway.updateFlag = orig;
    expect(r.ok).toBe(false);
    expect(w.items).toEqual([]);
  });
  it("GM points must be whole numbers (a fraction used to wipe the GM's points on the next read)", async () => {
    const w = world({ isGM: true });
    await w.svc.givePoints("t1", w.actors.hero, 3);
    expect((await w.svc.givePoints("t1", w.actors.hero, 1.5)).ok).toBe(false);
    expect((await w.svc.itemPoint("t1", w.actors.hero, "Item.x", Number.NaN)).ok).toBe(false);
    expect(w.svc.view("t1", w.actors.hero).prog.gm).toBe(3);
  });
  it("a character not on a shared tree cannot refund its nodes", async () => {
    const w = world({ progress: "shared" });
    await w.svc.learn("t1", w.actors.hero, "s");
    await w.svc.learn("t1", w.actors.hero, "a");
    expect((await w.svc.refund("t1", w.actors.rogue, "a", { byGM: false })).ok).toBe(false);
    expect(w.svc.view("t1", w.actors.hero).prog.ranks).toEqual({ s: 1, a: 1 });
  });
  it("a free capstone's next rank can be bought (it has no line in); refunding a group member takes back every rank of it (no capstone left on an incomplete group)", async () => {
    const t = capTree();
    const w = world({ tree: { nodes: t.nodes, links: t.links, groups: t.groups } });
    for (const id of ["s", "a", "b", "c"]) await w.svc.learn("t1", w.actors.hero, id);
    expect(w.svc.view("t1", w.actors.hero).prog.ranks).toEqual({ s: 1, a: 1, b: 1, c: 2 });
    const left = w.svc.view("t1", w.actors.hero).points.left;
    expect((await w.svc.refund("t1", w.actors.hero, "a")).ok).toBe(true);
    expect(w.svc.view("t1", w.actors.hero).prog.ranks).toEqual({ s: 1, b: 1 });
    expect(w.svc.view("t1", w.actors.hero).points.left).toBe(left + 3);
  });
  it("refund removed nodes also reaches characters who unlocked the tree, and waits for a learn in progress", async () => {
    const w = world({ isGM: true, tree: { assigned: [] } });
    w.actors.rogue._source.flags.buxaframework = { trees: { schemaVersion: 1, by: {}, unlocked: ["t1"] } };
    await w.svc.learn("t1", w.actors.rogue, "s");
    await w.svc.learn("t1", w.actors.rogue, "a");
    expect(w.items).toEqual(["rogue:Item.a1", "rogue:Item.a2"]);
    const tree = w.doc._source.flags.buxaframework.tree;
    w.doc._source.flags.buxaframework.tree = { ...tree, nodes: { s: tree.nodes.s }, links: [] };
    await w.svc.refundRemoved("t1");
    expect(w.items).toEqual([]);
    expect(w.svc.view("t1", w.actors.rogue).prog.ranks).toEqual({ s: 1 });
  });
});

describe("tree builds: bug hunt", () => {
  const setup = ({ swap = "free", failSave = false, failSwap = false, progress = "individual" } = {}) => {
    const arm = { on: false };
    const w = world({ progress, tree: { builds: { on: true, swap, items: ["Item.tome"] }, nodes: { s: n({ start: true }), a: n(), b: n() }, links: [{ a: "s", b: "a" }, { a: "s", b: "b" }],
      earn: { levels: { on: true, every: 1, points: 5 }, gm: true, item: { on: false, uuids: [] } } },
    failWrite: (action) => arm.on && ((failSave && action === "tree-build-save") || (failSwap && action === "tree-build-swap")) });
    let tomes = 1;
    const builds = createTreeBuilds({ trees: w.svc, takeItem: async () => (tomes > 0 ? (tomes--, true) : false) });
    return { ...w, builds, arm, tomes: () => tomes };
  };
  const twoBuilds = async (w) => {
    const hero = w.actors.hero;
    await w.svc.learn("t1", hero, "s"); await w.svc.learn("t1", hero, "a");
    await w.builds.save("t1", hero, -1, "Fire");
    await w.svc.reset("t1", hero, { viaBuild: true });
    await w.svc.learn("t1", hero, "s"); await w.svc.learn("t1", hero, "b");
    await w.builds.save("t1", hero, -1, "Ice");
  };
  it("if saving the build being left fails, nothing is reset and no price is taken", async () => {
    const w = setup({ swap: "item", failSave: true });
    await twoBuilds(w);
    await w.svc.learn("t1", w.actors.hero, "a");
    w.arm.on = true;
    expect((await w.builds.swap("t1", w.actors.hero, 0)).ok).toBe(false);
    expect(w.svc.view("t1", w.actors.hero).prog.ranks).toEqual({ s: 1, b: 1, a: 1 });
    expect(w.tomes()).toBe(1);
  });
  it("swap writes the reset and the new active build together (a half swap would save over the wrong slot)", async () => {
    const w = setup({ failSwap: true });
    await twoBuilds(w);
    w.arm.on = true;
    expect((await w.builds.swap("t1", w.actors.hero, 0)).ok).toBe(true);
    const p = w.svc.view("t1", w.actors.hero).prog;
    expect([p.active, p.ranks]).toEqual([0, { s: 1, a: 1 }]);
    await w.builds.swap("t1", w.actors.hero, 1);
    expect(w.svc.view("t1", w.actors.hero).prog.builds.map((b) => b.nodes)).toEqual([["s", "a"], ["s", "b"]]);
  });
  it("shared tree: two characters swapping at once run one after the other", async () => {
    const w = setup({ progress: "shared" });
    await twoBuilds(w);
    const [r1, r2] = await Promise.all([w.builds.swap("t1", w.actors.hero, 0), w.builds.swap("t1", w.actors.pal, 0)]);
    expect([r1.ok, r2.ok].filter(Boolean).length).toBe(1);
    expect(w.svc.view("t1", w.actors.hero).prog.ranks).toEqual({ s: 1, a: 1 });
  });
});

describe("tree reading: small leftovers", () => {
  it("a file whose tree is not an object is not a tree", () => {
    expect(importTree(JSON.stringify({ format: "buxa-skill-tree", tree: "hello" })).ok).toBe(false);
    expect(importTree(JSON.stringify({ format: "buxa-skill-tree", tree: [1, 2] })).ok).toBe(false);
  });
  it("the active build points at a build that exists", () => {
    expect(readProgress({ ...emptyProgress(), builds: [{ name: "A", nodes: [] }], active: 2 }).active).toBe(-1);
    expect(readProgress({ ...emptyProgress(), builds: [{ name: "A", nodes: [] }], active: 0 }).active).toBe(0);
  });
});

describe("follow-up fixes: GM take-back, path planner, tree delete", () => {
  const n = (o = {}) => ({ x: 0, y: 0, ranks: [{ cost: 1, rewards: [] }], ...o });
  const world = (extra = {}) => {
    const tree = { ...defaultTree("T"), assigned: ["hero"], ...extra };
    const doc = { id: "t1", _source: { flags: { buxaframework: { tree } } } };
    const hero = { id: "hero", uuid: "Actor.hero", _source: { flags: {} } };
    const write = (target, key, produce) => { const f = (target._source.flags.buxaframework ??= {}); f[key] = produce(f[key]); return { ok: true }; };
    const given = [];
    let gone = false;
    const trees = createTrees({ gateway: { updateFlag: async (t, k, p) => write(t, k, p) }, docs: { all: () => (gone ? [] : [doc]), create: async () => null, remove: async () => { gone = true; }, actor: () => hero }, levelOf: () => 9, isGM: () => true,
      rewards: { apply: async (_a, r) => { given.push(r.uuid); return { made: r.uuid }; }, undo: async (_a, rec) => { given.splice(given.indexOf(rec.made), 1); } } });
    return { trees, hero, given, isGone: () => gone };
  };
  it("the GM taking a group node back also takes the capstone back", async () => {
    const { trees, hero } = world({ groups: [{ id: "g", x: -10, y: -10, w: 300, h: 300, capstone: "c" }],
      nodes: { s: n({ start: true }), a: n({ x: 100 }), c: n({ x: 200 }) }, links: [{ a: "s", b: "a" }] });
    await trees.learn("t1", hero, "s");
    expect((await trees.learn("t1", hero, "a")).free).toEqual(["c"]);
    await trees.gmRank("t1", hero, "a", false);
    expect(trees.view("t1", hero).prog.ranks).toEqual({ s: 1 });
  });
  it("the planner never routes through a capstone or both ends of an or line", () => {
    const tree = readTree({ ...defaultTree("T"), groups: [{ id: "g", x: 90, y: -10, w: 30, h: 30, capstone: "c" }],
      nodes: { s: n({ start: true }), c: n({ x: 100 }), p: n({ x: 400, ranks: [{ cost: 1, rewards: [] }] }), q: n({ x: 500 }), z: n({ x: 600, ranks: [{ cost: 9, rewards: [] }] }), t: n({ x: 700 }) },
      links: [{ a: "s", b: "c" }, { a: "c", b: "t" }, { a: "s", b: "p" }, { a: "p", b: "q" }, { a: "q", b: "t" }, { a: "s", b: "z" }, { a: "z", b: "t" }, { a: "p", b: "t", or: true }] });
    expect(pathTo(tree, emptyProgress(), "c")).toBeNull();
    expect(pathTo(tree, emptyProgress(), "t").ids).toEqual(["s", "z", "t"]);
  });
  it("deleting a tree takes back everything it gave first", async () => {
    const { trees, hero, given, isGone } = world({ nodes: { s: n({ start: true, ranks: [{ cost: 1, rewards: [{ kind: "item", uuid: "Item.sword" }] }] }) } });
    await trees.learn("t1", hero, "s");
    expect(given).toEqual(["Item.sword"]);
    expect((await trees.remove("t1")).ok).toBe(true);
    expect(given).toEqual([]);
    expect(isGone()).toBe(true);
  });
  it("deleting a shared tree with progress but no one assigned still takes its rewards back", async () => {
    const tree = { ...defaultTree("T"), progress: "shared", assigned: ["hero"], nodes: { s: n({ start: true, ranks: [{ cost: 1, rewards: [{ kind: "item", uuid: "Item.sword" }] }] }) } };
    const doc = { id: "t1", _source: { flags: { buxaframework: { tree } } } };
    const hero = { id: "hero", uuid: "Actor.hero", _source: { flags: {} } };
    const write = (target, key, produce) => { const f = (target._source.flags.buxaframework ??= {}); f[key] = produce(f[key]); return { ok: true }; };
    const given = [];
    let gone = false;
    const trees = createTrees({ gateway: { updateFlag: async (t, k, p) => write(t, k, p) }, docs: { all: () => (gone ? [] : [doc]), create: async () => null, remove: async () => { gone = true; }, actor: (id) => (id === "hero" ? hero : null) }, levelOf: () => 9, isGM: () => true,
      rewards: { apply: async (_a, r) => { given.push(r.uuid); return { made: r.uuid }; }, undo: async (_a, rec) => { given.splice(given.indexOf(rec.made), 1); } } });
    await trees.learn("t1", hero, "s");
    expect(given).toEqual(["Item.sword"]);
    doc._source.flags.buxaframework.tree = { ...doc._source.flags.buxaframework.tree, assigned: [] };
    expect((await trees.remove("t1")).ok).toBe(true);
    expect(given).toEqual([]);
    expect(gone).toBe(true);
  });
});
