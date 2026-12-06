import { describe, it, expect, vi } from "vitest";
import { createWriteGateway } from "../src/services/write-gateway.mjs";
import { createInventory } from "../src/services/inventory.mjs";
import { defaultInventoryConfig } from "../src/core/inventory/board.mjs";
import { ITEM_RULES_VERSION, defaultItemRules } from "../src/core/items/rules.mjs";
import { makeDoc, silentLogger, ForcedDeletion } from "./stubs.mjs";

const M = "buxaframework";
let seq = 0;
const stackRules = (key, max = 10) => ({ [M]: { item: { ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION, stack: { key, max } } } });

function setup(mode = "complex", { failCreate = false } = {}) {
  const logger = silentLogger();
  const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger });
  const actor = makeDoc({ flags: {} }, { uuid: "Actor.a" });
  const map = new Map();
  actor.items = { get: (id) => map.get(id), [Symbol.iterator]: () => map.values() };
  const addItem = (name, source = {}) => {
    const id = `i${++seq}`;
    const doc = makeDoc({ system: { quantity: 1, ...(source.system ?? {}) }, flags: source.flags ?? {} }, { uuid: `Actor.a.Item.${id}` });
    Object.assign(doc, { id, name, img: "", toObject: () => ({ _id: id, name, system: { ...doc._source.system }, flags: doc._source.flags }) });
    map.set(id, doc);
    return doc;
  };
  const docs = {
    create: async (_a, list) => { if (failCreate) throw new Error("no"); return list.map((d) => addItem(d.name, d)); },
    remove: async (_a, ids) => ids.forEach((id) => map.delete(id))
  };
  const cfg = { ...defaultInventoryConfig(), mode, columns: 4, rows: 3, slots: 8 };
  const inv = createInventory({ gateway, getConfig: () => cfg, docs, logger });
  return { actor, inv, addItem, map };
}

describe("inventory service", () => {
  it("move writes a revisioned placement; a blocked move writes nothing (R9, R26)", async () => {
    const { actor, inv, addItem } = setup();
    const a = addItem("Sword");
    const b = addItem("Shield");
    expect((await inv.move(actor, a.id, { x: 0, y: 0, rot: 0 })).ok).toBe(true);
    await inv.move(actor, b.id, { x: 1, y: 0, rot: 0 });
    const writes = actor.writes.length;
    expect((await inv.move(actor, b.id, { x: 0, y: 0, rot: 0 })).reason).toBe("occupied");
    expect(actor.writes.length).toBe(writes);
    expect(actor._source.flags[M].inventory.rev).toBe(2);
  });
  it("receive places near the drop point and joins partial stacks (R38, R40)", async () => {
    const { actor, inv, addItem, map } = setup();
    const pot = addItem("Potion", { system: { quantity: 8 }, flags: stackRules("potk") });
    await inv.move(actor, pot.id, { x: 0, y: 0, rot: 0 });
    const res = await inv.receive(actor, { name: "Potion", system: { quantity: 5 }, flags: stackRules("potk") }, { prefer: { x: 3, y: 2 } });
    expect(res.ok).toBe(true);
    expect(map.get(pot.id)._source.system.quantity).toBe(10);
    expect(map.get(res.id)._source.system.quantity).toBe(3);
    expect(inv.board(actor).placed.find((p) => p.id === res.id)).toMatchObject({ x: 3, y: 2 });
  });
  it("split creates the new stack first and places it (R15)", async () => {
    const { actor, inv, addItem, map } = setup("simple");
    const arrows = addItem("Arrows", { system: { quantity: 20 }, flags: stackRules("arrk", 50) });
    await inv.move(actor, arrows.id, { slot: 0 });
    const r = await inv.split(actor, arrows.id, 5);
    expect(r.ok).toBe(true);
    expect(map.get(arrows.id)._source.system.quantity).toBe(15);
    expect(inv.board(actor).placed.find((p) => p.id === r.id)?.slot).toBe(1);
  });
  it("taking out part of a stack reduces it; all of it deletes; restore puts it back", async () => {
    const { actor, inv, addItem, map } = setup();
    const gem = addItem("Gem", { system: { quantity: 3, equipped: true } });
    const part = await inv.takeOut(actor, gem.id, 2);
    expect(part.data.system).toMatchObject({ quantity: 2, equipped: false });
    expect(map.get(gem.id)._source.system.quantity).toBe(1);
    await part.restore();
    expect(map.get(gem.id)._source.system.quantity).toBe(3);
    await inv.takeOut(actor, gem.id, 3);
    expect(map.has(gem.id)).toBe(false);
  });
  it("auto-pack places everything in order when asked (R18)", async () => {
    const { actor, inv, addItem } = setup();
    addItem("Bow"); addItem("Axe");
    await inv.autoPack(actor, "name");
    expect(inv.board(actor).placed.map((p) => [p.name, p.x])).toEqual([["Bow", 1], ["Axe", 0]]);
  });
});

import { defaultCompartment } from "../src/core/storage/storage.mjs";
describe("bags on actors (M6; storage R15–R24)", () => {
  const bagFlags = (comps) => ({ [M]: { item: { ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION, storage: { compartments: comps } } } });
  it("an item goes into a compartment, leaves the grid, and comes back out to the grid", async () => {
    const { actor, inv, addItem } = setup();
    const pack = addItem("Pack", { flags: bagFlags([defaultCompartment("m", "Main", 2, 2)]) });
    const potion = addItem("Potion");
    await inv.move(actor, potion.id, { x: 2, y: 0, rot: 0 });
    expect((await inv.moveToBag(actor, potion.id, pack.id)).ok).toBe(true);
    expect(inv.board(actor).placed.map((p) => p.id)).not.toContain(potion.id);
    expect(inv.bagBoards(actor, pack.id)[0].placed.map((p) => p.id)).toEqual([potion.id]);
    expect((await inv.move(actor, potion.id, { x: 3, y: 2, rot: 0 })).ok).toBe(true);
    expect(inv.bagBoards(actor, pack.id)[0].placed).toEqual([]);
    expect(inv.board(actor).placed.map((p) => p.id)).toContain(potion.id);
  });
  it("a bag never goes into itself or into a bag inside it", async () => {
    const { actor, inv, addItem } = setup();
    const pack = addItem("Pack", { flags: bagFlags([defaultCompartment("m", "Main", 3, 3)]) });
    const pouch = addItem("Pouch", { flags: bagFlags([defaultCompartment("m", "Main", 1, 1)]) });
    expect(await inv.moveToBag(actor, pack.id, pack.id)).toMatchObject({ ok: false, reason: "bag-cycle" });
    expect((await inv.moveToBag(actor, pouch.id, pack.id)).ok).toBe(true);
    expect(await inv.moveToBag(actor, pack.id, pouch.id)).toMatchObject({ ok: false, reason: "bag-cycle" });
  });
  it("a bag leaves with everything inside, in place, and arrives on another actor the same way (R15, R17)", async () => {
    const from = setup();
    const pack = from.addItem("Pack", { flags: bagFlags([defaultCompartment("m", "Main", 3, 2)]) });
    const pouch = from.addItem("Pouch", { flags: bagFlags([defaultCompartment("p", "Coins", 2, 1)]) });
    const coin = from.addItem("Coin");
    await from.inv.moveToBag(from.actor, pouch.id, pack.id, "m", { x: 2, y: 1, rot: 0 });
    await from.inv.moveToBag(from.actor, coin.id, pouch.id, "p", { x: 1, y: 0, rot: 0 });
    const out = await from.inv.takeOut(from.actor, pack.id, 1);
    expect(out.ok).toBe(true);
    expect(from.map.size).toBe(0);
    expect(out.data.flags[M].bagContents).toHaveLength(2);
    const to = setup();
    const got = await to.inv.receive(to.actor, out.data);
    expect(got.ok).toBe(true);
    expect(to.map.size).toBe(3);
    const newPack = got.id;
    const outer = to.inv.bagBoards(to.actor, newPack)[0].placed;
    expect(outer).toHaveLength(1);
    expect(outer[0]).toMatchObject({ name: "Pouch", x: 2, y: 1 });
    const inner = to.inv.bagBoards(to.actor, outer[0].id)[0].placed;
    expect(inner[0]).toMatchObject({ name: "Coin", x: 1, y: 0 });
    // The bag's own data no longer carries the packed copy once unpacked.
    expect(to.actor.items.get(newPack)._source.flags[M].bagContents).toBeUndefined();
  });

  it("two splits at once never make more than the stack had (no duplicate)", async () => {
    const { actor, inv, addItem, map } = setup("simple");
    const arrows = addItem("Arrows", { system: { quantity: 5 }, flags: stackRules("arrk2", 50) });
    await inv.move(actor, arrows.id, { slot: 0 });
    await Promise.all([inv.split(actor, arrows.id, 2), inv.split(actor, arrows.id, 2)]);
    const total = [...map.values()].reduce((n, d) => n + d._source.system.quantity, 0);
    expect(total).toBe(5);
  });

  it("a stack given away while it is split is not counted twice", async () => {
    const { actor, inv, addItem, map } = setup("simple");
    const a = addItem("Arrows", { system: { quantity: 6 }, flags: stackRules("arrk3", 50) });
    await inv.move(actor, a.id, { slot: 0 });
    const [split, taken] = await Promise.all([inv.split(actor, a.id, 2), inv.takeOut(actor, a.id, 6)]);
    const left = [...map.values()].reduce((n, d) => n + d._source.system.quantity, 0);
    expect(split.ok).toBe(true);
    expect(taken).toMatchObject({ ok: false, reason: "bad-amount" });
    expect(left).toBe(6);
  });

  it("an item with evolution progress only moves whole (split or part of it would copy its quests)", async () => {
    const { actor, inv, addItem } = setup("simple");
    const evo = { schemaVersion: 1, rev: 1, evolutions: { div: { state: "locked", quests: { q: { value: 3, state: "open" } } } } };
    const arrows = addItem("Arrows", { system: { quantity: 4 }, flags: { [M]: { ...stackRules("arrk9", 50)[M], evolution: evo } } });
    await inv.move(actor, arrows.id, { slot: 0 });
    expect(await inv.split(actor, arrows.id, 2)).toEqual({ ok: false, reason: "evolving" });
    expect(await inv.takeOut(actor, arrows.id, 1)).toEqual({ ok: false, reason: "evolving" });
    expect((await inv.takeOut(actor, arrows.id, 4)).ok).toBe(true);
  });

  it("an actor several players own (party storage): splits go through the GM and still never duplicate", async () => {
    const logger = silentLogger();
    const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger });
    const base = setup("simple");
    const handlers = {};
    const authority = { register: (op, fn) => { handlers[op] = fn; }, request: async (op, payload) => ({ ok: true, result: await handlers[op]({ payload, senderId: "p1" }) }) };
    base.actor.testUserPermission = () => true;
    base.actor.documentName = "Actor";
    const inv = createInventory({ gateway, getConfig: () => ({ ...defaultInventoryConfig(), mode: "simple", columns: 4, rows: 3, slots: 8 }),
      docs: { create: async (_a, list) => list.map((d) => base.addItem(d.name, d)), remove: async (_a, ids) => ids.forEach((id) => base.map.delete(id)) },
      logger, authority, isShared: () => true, resolveActor: () => base.actor, userOf: () => ({ id: "p1" }) });
    inv.register();
    const arrows = base.addItem("Arrows", { system: { quantity: 5 }, flags: stackRules("arrkS", 50) });
    await inv.move(base.actor, arrows.id, { slot: 0 });
    const spy = vi.spyOn(authority, "request");
    await Promise.all([inv.split(base.actor, arrows.id, 2), inv.split(base.actor, arrows.id, 2)]);
    expect(spy).toHaveBeenCalledWith("inventory.split", expect.objectContaining({ itemId: arrows.id }));
    expect([...base.map.values()].reduce((n, d) => n + d._source.system.quantity, 0)).toBe(5);
  });

  it("on the party, a used-up recharge material goes through the GM queue, never shrinking the stack twice", async () => {
    const logger = silentLogger();
    const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger });
    const base = setup("simple");
    const handlers = {};
    const authority = { register: (op, fn) => { handlers[op] = fn; }, request: async (op, payload) => ({ ok: true, result: await handlers[op]({ payload, senderId: "p1" }) }) };
    base.actor.testUserPermission = () => true;
    base.actor.documentName = "Actor";
    const inv = createInventory({ gateway, getConfig: () => ({ ...defaultInventoryConfig(), mode: "simple", columns: 4, rows: 3, slots: 8 }),
      docs: { create: async (_a, list) => list.map((d) => base.addItem(d.name, d)), remove: async (_a, ids) => ids.forEach((id) => base.map.delete(id)) },
      logger, authority, isShared: () => true, resolveActor: () => base.actor, userOf: () => ({ id: "p1" }) });
    inv.register();
    const dust = base.addItem("Dust", { system: { quantity: 5 }, flags: stackRules("dustC", 50) });
    const spy = vi.spyOn(authority, "request");
    const res = await Promise.all([inv.consume(base.actor, dust.id, 1), inv.takeOut(base.actor, dust.id, 2)]);
    expect(spy).toHaveBeenCalledWith("inventory.consume", expect.objectContaining({ itemId: dust.id, quantity: 1 }));
    expect(res.map((r) => r.ok)).toEqual([true, true]);
    expect(base.map.get(dust.id)._source.system.quantity).toBe(2);
    expect(await inv.consume(base.actor, dust.id, 3)).toEqual({ ok: false, reason: "bad-amount" });
  });

  it("owner 2026-11-27: on the party, moves go through the GM one at a time, so two players never land in the same square", async () => {
    const logger = silentLogger();
    const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger });
    const base = setup("simple");
    const handlers = {};
    const authority = { register: (op, fn) => { handlers[op] = fn; }, request: async (op, payload) => ({ ok: true, result: await handlers[op]({ payload, senderId: "p1" }) }) };
    base.actor.testUserPermission = () => true;
    base.actor.documentName = "Actor";
    const inv = createInventory({ gateway, getConfig: () => ({ ...defaultInventoryConfig(), mode: "simple", columns: 4, rows: 3, slots: 8 }),
      docs: { create: async (_a, list) => list.map((d) => base.addItem(d.name, d)), remove: async (_a, ids) => ids.forEach((id) => base.map.delete(id)) },
      logger, authority, isShared: () => true, resolveActor: () => base.actor, userOf: () => ({ id: "p1" }) });
    inv.register();
    const a = base.addItem("Rope");
    const b = base.addItem("Torch");
    const spy = vi.spyOn(authority, "request");
    const [ra, rb] = await Promise.all([inv.move(base.actor, a.id, { slot: 5 }), inv.move(base.actor, b.id, { slot: 5 })]);
    expect(spy).toHaveBeenCalledWith("inventory.move", expect.objectContaining({ itemId: a.id }));
    expect(ra.ok).toBe(true);
    // The second one is planned on the board after the first: it swaps or is refused, never lands on top of it.
    const placed = inv.board(base.actor).placed;
    expect(placed.filter((p) => p.slot === 5).length).toBe(1);
    expect(new Set(placed.map((p) => p.slot)).size).toBe(placed.length);
    expect(typeof rb.ok).toBe("boolean");
  });

  it("a failed partial take adds the amount back to the stack as it is now", async () => {
    const logger = silentLogger();
    const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger });
    const base = setup("simple");
    const inv = createInventory({ gateway, getConfig: () => ({ ...defaultInventoryConfig(), mode: "simple", columns: 4, rows: 3, slots: 8 }),
      docs: { create: async (_a, list) => list.map((d) => base.addItem(d.name, d)), remove: async (_a, ids) => ids.forEach((id) => base.map.delete(id)) }, logger });
    const arrows = base.addItem("Arrows", { system: { quantity: 10 }, flags: stackRules("arrkR", 50) });
    const first = await inv.takeOut(base.actor, arrows.id, 3);
    const second = await inv.takeOut(base.actor, arrows.id, 2);
    expect(first.ok && second.ok).toBe(true);
    await first.restore();
    // 10 − 3 − 2 = 5 left; undoing the first gives 8, not the old 10 (which would copy the 2 that left).
    expect(base.map.get(arrows.id)._source.system.quantity).toBe(8);
  });
});
