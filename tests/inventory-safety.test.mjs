// Data safety of inventory moves (CLAUDE.md rule 7): failed or repeated writes never lose or duplicate items.
import { describe, it, expect } from "vitest";
import { createWriteGateway } from "../src/services/write-gateway.mjs";
import { createInventory } from "../src/services/inventory.mjs";
import { createLoot } from "../src/services/loot.mjs";
import { createBagAccess } from "../src/services/bag-access.mjs";
import { createItemUse } from "../src/services/item-use.mjs";
import { defaultInventoryConfig } from "../src/core/inventory/board.mjs";
import { ITEM_RULES_VERSION, defaultItemRules } from "../src/core/items/rules.mjs";
import { defaultCompartment } from "../src/core/storage/storage.mjs";
import { defaultLootRules, makeRecord } from "../src/core/loot/records.mjs";
import { defaultOpening } from "../src/core/storage/opening.mjs";
import { packedOf } from "../src/core/storage/packed.mjs";
import { makeDoc, silentLogger, ForcedDeletion } from "./stubs.mjs";

const M = "buxaframework";
const rules = (over = {}) => ({ [M]: { item: { ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION, ...over } } });
const bagFlags = (comps) => rules({ storage: { compartments: comps } });

function setup(mode = "complex") {
  const logger = silentLogger();
  const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger });
  const actor = makeDoc({ flags: {} }, { uuid: "Actor.a" });
  const map = new Map();
  let seq = 0;
  actor.items = { get: (id) => map.get(id), [Symbol.iterator]: () => map.values() };
  const fail = { create: 0, remove: false, update: new Set(), delay: 0 };
  const addItem = (name, source = {}) => {
    const id = `i${++seq}`;
    const doc = makeDoc({ system: { quantity: 1, ...(source.system ?? {}) }, flags: structuredClone(source.flags ?? {}) }, { uuid: `Actor.a.Item.${id}` });
    const update = doc.update;
    doc.update = async (data) => { if (fail.update.has(id)) throw new Error("refused"); return update(data); };
    Object.assign(doc, { id, name, img: "", toObject: () => ({ _id: id, name, system: { ...doc._source.system }, flags: structuredClone(doc._source.flags) }) });
    map.set(id, doc);
    return doc;
  };
  const docs = {
    // fail.create = n: the n-th create from now on throws (1 = the next one).
    create: async (_a, list) => { if (fail.delay) await new Promise((r) => setTimeout(r, fail.delay)); if (fail.create && --fail.create === 0) throw new Error("no"); return list.map((d) => addItem(d.name, d)); },
    remove: async (_a, ids) => { if (fail.remove) throw new Error("no"); ids.forEach((id) => map.delete(id)); }
  };
  const cfg = { ...defaultInventoryConfig(), mode, columns: 4, rows: 3, slots: 8 };
  const inv = createInventory({ gateway, getConfig: () => cfg, docs, logger });
  return { actor, inv, addItem, map, fail, gateway, logger };
}

const names = (map) => [...map.values()].map((d) => `${d.name}x${d._source.system.quantity}`).sort();

describe("inventory writes that fail never duplicate or lose items", () => {
  it("split: when the original cannot shrink, the new stack is removed again (no copy)", async () => {
    const { actor, inv, addItem, map, fail } = setup("simple");
    const arrows = addItem("Arrows", { system: { quantity: 20 }, flags: rules({ stack: { key: "arrk", max: 50 } }) });
    await inv.move(actor, arrows.id, { slot: 0 });
    fail.update.add(arrows.id);
    const r = await inv.split(actor, arrows.id, 5);
    expect(r.ok).toBe(false);
    expect(names(map)).toEqual(["Arrowsx20"]);
  });

  it("take out a bag: when the deletion fails, the bag and its contents all stay", async () => {
    const { actor, inv, addItem, map, fail } = setup();
    const pack = addItem("Pack", { flags: bagFlags([defaultCompartment("m", "Main", 2, 2)]) });
    const gem = addItem("Gem");
    await inv.moveToBag(actor, gem.id, pack.id);
    fail.remove = true;
    const out = await inv.takeOut(actor, pack.id, 1);
    expect(out).toMatchObject({ ok: false, reason: "write-failed" });
    expect(names(map)).toEqual(["Gemx1", "Packx1"]);
    expect(inv.bagBoards(actor, pack.id)[0].placed.map((p) => p.id)).toEqual([gem.id]);
  });

  it("take part of a bag stack: when its contents cannot leave, the stack grows back and the actor's queue keeps working", async () => {
    const { actor, inv, addItem, map, fail } = setup();
    const pack = addItem("Pack", { system: { quantity: 2 }, flags: bagFlags([defaultCompartment("m", "Main", 2, 2)]) });
    const gem = addItem("Gem");
    await inv.moveToBag(actor, gem.id, pack.id);
    fail.remove = true;
    const timeout = new Promise((r) => setTimeout(() => r("stalled"), 500));
    const out = await Promise.race([inv.takeOut(actor, pack.id, 1), timeout]);
    expect(out).toMatchObject({ ok: false, reason: "write-failed" });
    expect(names(map)).toEqual(["Gemx1", "Packx2"]);
    fail.remove = false;
    // The next stack change on this actor still runs (the rollback did not wait for the queue it was running in).
    expect(await Promise.race([inv.takeOut(actor, gem.id, 1), new Promise((r) => setTimeout(() => r("stalled"), 500))])).toMatchObject({ ok: true });
  });

  it("receive a bag: when its contents cannot be unpacked, no half bag stays behind", async () => {
    const from = setup();
    const pack = from.addItem("Pack", { flags: bagFlags([defaultCompartment("m", "Main", 2, 2)]) });
    const gem = from.addItem("Gem");
    await from.inv.moveToBag(from.actor, gem.id, pack.id);
    const out = await from.inv.takeOut(from.actor, pack.id, 1);
    const to = setup();
    to.fail.create = 2; // the bag is created, its contents fail
    const got = await to.inv.receive(to.actor, out.data);
    expect(got.ok).toBe(false);
    expect(to.map.size).toBe(0);
  });

  it("two stacks arriving at once and joining the same partial stack: no quantity lost", async () => {
    const { actor, inv, addItem, map } = setup();
    const stack = rules({ stack: { key: "potk", max: 10 } });
    const pot = addItem("Potion", { system: { quantity: 5 }, flags: stack });
    await inv.move(actor, pot.id, { x: 0, y: 0, rot: 0 });
    const a = addItem("Potion", { system: { quantity: 3 }, flags: stack });
    const b = addItem("Potion", { system: { quantity: 3 }, flags: stack });
    await Promise.all([inv.merge(actor, a.id, pot.id), inv.merge(actor, b.id, pot.id)]);
    const total = [...map.values()].reduce((s, d) => s + d._source.system.quantity, 0);
    expect(total).toBe(11);
    expect(map.get(pot.id)._source.system.quantity).toBe(10);
  });

  it("two quick take-outs from the same stack: what left plus what stayed is what there was", async () => {
    const { actor, inv, addItem, map } = setup();
    const gem = addItem("Gem", { system: { quantity: 5 } });
    const outs = await Promise.all([inv.takeOut(actor, gem.id, 2), inv.takeOut(actor, gem.id, 2)]);
    const left = map.get(gem.id)?._source.system.quantity ?? 0;
    const taken = outs.filter((o) => o.ok).reduce((s, o) => s + o.data.system.quantity, 0);
    expect(left + taken).toBe(5);
  });

  it("a worn item cannot go into a bag before it is taken off (its equipped flag would stay on)", async () => {
    const { actor, inv, addItem } = setup();
    const pack = addItem("Pack", { flags: bagFlags([defaultCompartment("m", "Main", 2, 2)]) });
    const ring = addItem("Ring");
    const slot = inv.context(actor).layout.slots[0];
    actor._source.flags[M] = { inventory: { schemaVersion: 1, rev: 1, cells: {}, slots: {}, equip: { [ring.id]: { slot: slot.id, pos: 0 } }, active: {}, bags: {} } };
    expect(inv.equipment(actor).worn.has(ring.id)).toBe(true);
    expect(await inv.moveToBag(actor, ring.id, pack.id)).toMatchObject({ ok: false, reason: "worn" });
  });

  it("auto-pack leaves bagged and worn-off-grid items out of the grid (no holes, no false overflow)", async () => {
    const { actor, inv, addItem } = setup("simple");
    const pack = addItem("Pack", { flags: bagFlags([defaultCompartment("m", "Main", 2, 2)]) });
    const a = addItem("Apple");
    await inv.moveToBag(actor, a.id, pack.id);
    addItem("Bow");
    await inv.autoPack(actor, "name");
    const placed = inv.board(actor).placed.map((p) => [p.name, p.slot]);
    // Bow then Pack from slot 0; the Apple (in the Pack) takes no slot.
    expect(placed).toEqual([["Pack", 1], ["Bow", 0]]);
    expect(actor._source.flags[M].inventory.slots[a.id]).toBeUndefined();
    expect(inv.bagBoards(actor, pack.id)[0].placed.map((p) => p.id)).toEqual([a.id]);
  });
});

function ground({ gm = false } = {}) {
  const w = setup();
  w.actor.name = "Aria";
  w.actor.testUserPermission = () => true;
  w.actor.deleteEmbeddedDocuments = async (_t, ids) => ids.forEach((id) => w.map.delete(id));
  const scene = makeDoc({ flags: {} }, { uuid: "Scene.s" });
  scene.id = "s";
  const user = { id: "u", isGM: gm };
  const token = { x: 400, y: 400, width: 1, height: 1 };
  const created = [];
  let calls = 0; // the first world item is slow to create: the second request overtakes it
  const F = {
    scene: () => scene, actor: async () => w.actor, user: () => user, tokensOf: () => [token],
    doc: async (uuid) => (uuid === "Item.w" ? { uuid, toObject: () => ({ name: "Relic", system: {}, flags: {} }), testUserPermission: () => true } : null),
    grid: () => ({ size: 100, distance: 5, rect: { x: 0, y: 0, width: 5000, height: 1000 } }), chat: async () => {},
    createWorldItem: async (data) => { await new Promise((r) => setTimeout(r, calls++ ? 1 : 20)); const it = { id: `w${created.length}`, data }; created.push(it); return it; },
    deleteWorldItem: async (it) => { created.splice(created.indexOf(it), 1); },
    canCreateItems: () => true
  };
  let n = 0;
  const lootRules = { ...defaultLootRules(), dropRange: { enabled: false, distance: 5 } };
  const loot = createLoot({ gateway: w.gateway, authority: { register() {}, request() {} }, inventory: w.inv, getRules: () => lootRules, foundry: F, newId: () => `r${++n}`, logger: w.logger });
  const access = createBagAccess({ gateway: w.gateway, authority: { register() {}, request() {} }, inventory: w.inv, loot, getRules: () => lootRules, foundry: F, newId: () => `n${++n}`, logger: w.logger });
  const items = () => scene._source.flags[M]?.loot?.items ?? {};
  const put = (rec) => { scene._source.flags[M] = { loot: { schemaVersion: 1, rev: 0, items: { ...items(), [rec.id]: rec } } }; };
  const req = (payload) => ({ payload: { sceneId: "s", actorUuid: "Actor.a", ...payload }, senderId: "u" });
  return { ...w, scene, loot, access, items, put, req, created };
}

describe("ground items: repeated or concurrent requests", () => {
  it("two pickups of the same ground item at once: only one arrives", async () => {
    const g = ground();
    g.put(makeRecord({ id: "gem", data: { name: "Gem", system: { quantity: 1 }, flags: {} }, quantity: 1, point: { x: 500, y: 450 }, size: 100, at: 1 }));
    const res = await Promise.allSettled([g.loot.handlers.handlePickup(g.req({ recordId: "gem" })), g.loot.handlers.handlePickup(g.req({ recordId: "gem" }))]);
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    // "changed" (record already gone at write time) or "busy" (the scene changed under it): either way refused.
    expect(["changed", "busy"]).toContain(res.find((r) => r.status === "rejected").reason.message);
    expect(names(g.map)).toEqual(["Gemx1"]);
    expect(g.items().gem).toBeUndefined();
  });

  it("two 'to the Items sidebar' requests at once: one world item", async () => {
    const g = ground({ gm: true });
    g.put(makeRecord({ id: "gem", data: { name: "Gem", system: { quantity: 1 }, flags: {} }, quantity: 1, point: { x: 500, y: 450 }, size: 100, at: 1 }));
    await Promise.allSettled([g.loot.handlers.handleToWorld(g.req({ recordId: "gem" })), g.loot.handlers.handleToWorld(g.req({ recordId: "gem" }))]);
    expect(g.created).toHaveLength(1);
  });

  it("a drop with a broken point is refused and the item stays (NaN would damage the scene's loot)", async () => {
    const g = ground();
    const gem = g.addItem("Gem");
    await expect(g.loot.handlers.handleDrop(g.req({ itemId: gem.id, point: { x: "nope", y: 1 } }))).rejects.toThrow("bad-point");
    expect(names(g.map)).toEqual(["Gemx1"]);
    expect(g.items()).toEqual({});
  });

  it("a ground item stowed in a ground bag while someone picks it up: never in both places", async () => {
    const g = ground();
    const chest = makeRecord({ id: "chest", data: { name: "Chest", system: { quantity: 1 }, flags: bagFlags([defaultCompartment("c", "Main", 3, 2)]) }, quantity: 1, point: { x: 500, y: 450 }, size: 100, at: 1 });
    chest.data.flags[M].item.storage.opening = defaultOpening();
    g.put(chest);
    g.put(makeRecord({ id: "rope", data: { name: "Rope", system: { quantity: 1 }, flags: {} }, quantity: 1, point: { x: 550, y: 450 }, size: 100, at: 1 }));
    await g.access.handlers.handleOpen(g.req({ recordId: "chest" }));
    // The pickup's item creation is slow: the stow finishes while it is under way.
    g.fail.delay = 30;
    const pickup = g.loot.handlers.handlePickup(g.req({ recordId: "rope" })).catch(() => null);
    await g.access.handlers.handleStow(g.req({ recordId: "chest", itemRecordId: "rope" })).catch(() => null);
    await pickup;
    const inBag = packedOf(g.items().chest.data).filter((c) => c.data.name === "Rope").length;
    const onActor = [...g.map.values()].filter((d) => d.name === "Rope").length;
    expect(inBag + onActor + (g.items().rope ? 1 : 0)).toBe(1);
  });

  it("a player cannot copy a sidebar or compendium item into a ground bag (endless copies); the GM can", async () => {
    const chestOf = (g) => {
      const chest = makeRecord({ id: "chest", data: { name: "Chest", system: { quantity: 1 }, flags: bagFlags([defaultCompartment("c", "Main", 3, 2)]) }, quantity: 1, point: { x: 500, y: 450 }, size: 100, at: 1 });
      chest.data.flags[M].item.storage.opening = defaultOpening();
      g.put(chest);
    };
    const p = ground();
    chestOf(p);
    await p.access.handlers.handleOpen(p.req({ recordId: "chest" }));
    await expect(p.access.handlers.handlePlaceWorld(p.req({ recordId: "chest", itemUuid: "Item.w" }))).rejects.toThrow("not-allowed");
    expect(packedOf(p.items().chest.data)).toEqual([]);
    const gm = ground({ gm: true });
    chestOf(gm);
    await gm.access.handlers.handlePlaceWorld(gm.req({ recordId: "chest", itemUuid: "Item.w" }));
    expect(packedOf(gm.items().chest.data).map((c) => c.data.name)).toEqual(["Relic"]);
  });

  it("dropping out of a ground bag with a broken point is refused", async () => {
    const g = ground({ gm: true });
    const chest = makeRecord({ id: "chest", data: { name: "Chest", system: { quantity: 1 }, flags: { [M]: { ...bagFlags([defaultCompartment("c", "Main", 3, 2)])[M],
      bagContents: [{ id: "g", place: { bag: "__outer__", comp: "c", x: 0, y: 0, rot: 0 }, data: { name: "Gem", system: { quantity: 1 }, flags: {} } }] } } }, quantity: 1, point: { x: 500, y: 450 }, size: 100, at: 1 });
    g.put(chest);
    await expect(g.access.handlers.handleDropOut(g.req({ recordId: "chest", entryId: "g", point: { x: NaN, y: 0 } }))).rejects.toThrow("bad-point");
    expect(packedOf(g.items().chest.data)).toHaveLength(1);
  });
});

describe("item use: the card says what really happens", () => {
  it("a bag holding items spends its last charge: the card says disabled, and nothing is destroyed", async () => {
    const logger = silentLogger();
    const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger });
    const inventory = { schemaVersion: 1, rev: 1, cells: {}, slots: {}, equip: {}, active: {}, bags: { gem: { bag: "bag", comp: "m", x: 0, y: 0, rot: 0 } } };
    const actor = { documentName: "Actor", _source: { flags: { [M]: { inventory } } }, items: { get: (id) => (id === "gem" ? {} : null) } };
    const doc = makeDoc({ system: { quantity: 1 } }, { uuid: "Actor.a.Item.bag" });
    Object.assign(doc, { id: "bag", parent: actor, isOwner: true });
    const cards = [];
    const deleteItem = async () => { throw new Error("must not delete"); };
    const uses = createItemUse({ gateway, roll: async (f) => ({ total: 1, formula: f }), postChat: async (_i, card) => { cards.push(card); }, deleteItem, createTransformed: async () => null, logger });
    const res = await uses.use(doc, { ...defaultItemRules(), uses: { max: 1, onExhaust: "destroy" } });
    expect(res.outcome.action).toBe("disable");
    expect(cards[0].outcome.action).toBe("disable");
  });
});
