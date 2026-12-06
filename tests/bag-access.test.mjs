import { describe, it, expect } from "vitest";
import { createWriteGateway } from "../src/services/write-gateway.mjs";
import { createInventory } from "../src/services/inventory.mjs";
import { createLoot } from "../src/services/loot.mjs";
import { createBagAccess } from "../src/services/bag-access.mjs";
import { defaultInventoryConfig } from "../src/core/inventory/board.mjs";
import { ITEM_RULES_VERSION, defaultItemRules } from "../src/core/items/rules.mjs";
import { defaultLootRules, makeRecord } from "../src/core/loot/records.mjs";
import { defaultCompartment } from "../src/core/storage/storage.mjs";
import { defaultOpening } from "../src/core/storage/opening.mjs";
import { packedOf } from "../src/core/storage/packed.mjs";
import { makeDoc, silentLogger, ForcedDeletion } from "./stubs.mjs";

const M = "buxaframework";
const rules = (over = {}) => ({ ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION, ...over });

function world({ gm = false, near = true, opening = defaultOpening(), keys = [] } = {}) {
  const logger = silentLogger();
  const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger });
  const actor = makeDoc({ flags: {} }, { uuid: "Actor.a" });
  actor.name = "Aria";
  actor.testUserPermission = () => true;
  const map = new Map();
  let seq = 0;
  actor.items = { get: (id) => map.get(id), [Symbol.iterator]: () => map.values() };
  actor.deleteEmbeddedDocuments = async (_t, ids) => ids.forEach((id) => map.delete(id));
  const addItem = (name, source = {}) => {
    const id = `i${++seq}`;
    const doc = makeDoc({ system: { quantity: 1, ...(source.system ?? {}) }, flags: source.flags ?? {} }, { uuid: `Actor.a.Item.${id}` });
    Object.assign(doc, { id, name, img: "", toObject: () => ({ _id: id, name, system: { ...doc._source.system }, flags: structuredClone(doc._source.flags) }) });
    map.set(id, doc);
    return doc;
  };
  const docs = { create: async (_a, list) => list.map((d) => addItem(d.name, d)), remove: async (_a, ids) => ids.forEach((id) => map.delete(id)) };
  const inventory = createInventory({ gateway, getConfig: () => ({ ...defaultInventoryConfig(), mode: "complex", columns: 6, rows: 4 }), docs, logger });
  const scene = makeDoc({ flags: {} }, { uuid: "Scene.s" });
  scene.id = "s";
  const user = { id: "u", isGM: gm };
  const token = { x: near ? 400 : 4000, y: 400, width: 1, height: 1 };
  const F = { scene: () => scene, actor: async () => actor, doc: async (uuid) => (uuid === "Item.bent" ? { uuid, toObject: () => ({ name: "Bent Key", system: {}, flags: {} }), testUserPermission: () => true } : null), user: () => user, tokensOf: () => [token],
    grid: () => ({ size: 100, distance: 5, rect: { x: 0, y: 0, width: 5000, height: 1000 } }), chat: async () => {} };
  let n = 0;
  const lootRules = defaultLootRules();
  const loot = createLoot({ gateway, authority: { register() {}, request() {} }, inventory, getRules: () => lootRules, foundry: F, newId: () => `r${++n}`, logger });
  const access = createBagAccess({ gateway, authority: { register() {}, request() {} }, inventory, loot, getRules: () => lootRules, foundry: F, newId: () => `n${++n}`, logger });
  // A chest on the ground with a gem inside.
  const chestData = { name: "Chest", system: { quantity: 1 }, flags: { [M]: { item: rules({ storage: { compartments: [defaultCompartment("c1", "Main", 3, 2)], opening } }),
    bagContents: [{ id: "g", place: { bag: "__outer__", comp: "c1", x: 0, y: 0, rot: 0 }, data: { name: "Gem", system: { quantity: 1 }, flags: {} } }] } } };
  const record = makeRecord({ id: "chest", data: chestData, quantity: 1, point: { x: 500, y: 450 }, size: 100, at: 1 });
  scene._source.flags[M] = { loot: { schemaVersion: 1, rev: 0, items: { chest: record } } };
  for (const k of keys) addItem(k.name, { flags: k.flags ?? {} });
  const rec = () => scene._source.flags[M].loot.items.chest;
  const call = (h, payload) => access.handlers[h]({ payload: { sceneId: "s", actorUuid: "Actor.a", recordId: "chest", ...payload }, senderId: "u" });
  return { access, actor, map, rec, call, addItem, loot, inventory, scene };
}

const key = { uuid: "Item.key", name: "Rusty Key", match: "name" };

describe("ground bags (boards 26, 27)", () => {
  it("anyone in reach opens it; too far is refused; take and put need it open", async () => {
    const w = world();
    await expect(w.call("handleTake", { entryId: "g" })).rejects.toThrow("not-open");
    expect((await w.call("handleOpen", {})).name).toBe("Chest");
    const far = world({ near: false });
    await expect(far.call("handleOpen", {})).rejects.toThrow("too-far");
  });

  it("taking moves the item to the character and out of the bag; putting stores it back", async () => {
    const w = world();
    await w.call("handleOpen", {});
    await w.call("handleTake", { entryId: "g" });
    expect([...w.map.values()].map((d) => d.name)).toEqual(["Gem"]);
    expect(packedOf(w.rec().data)).toEqual([]);
    const gem = [...w.map.values()][0];
    await w.call("handlePut", { itemId: gem.id, target: { comp: "c1", x: 2, y: 1, rot: 0 } });
    expect(w.map.size).toBe(0);
    expect(packedOf(w.rec().data).map((c) => [c.data.name, c.place.x, c.place.y])).toEqual([["Gem", 2, 1]]);
  });

  it("locked: a key write a preUpdate hook cancelled does not open the bag", async () => {
    const opening = { ...defaultOpening(), key, then: "break", once: true };
    const w = world({ opening, keys: [{ name: "Rusty Key" }] });
    [...w.map.values()][0].update = async () => undefined;
    await expect(w.call("handleOpen", {})).rejects.toThrow("write-failed");
    expect(w.rec().data.flags[M].unlocked).not.toBe(true);
  });

  it("locked: no key, no entry; the key's rule runs once and the bag stays unlocked", async () => {
    const opening = { ...defaultOpening(), key, then: "break", once: true };
    const none = world({ opening });
    await expect(none.call("handleOpen", {})).rejects.toThrow("no-key|Rusty Key");
    const w = world({ opening, keys: [{ name: "Rusty Key" }] });
    expect((await w.call("handleOpen", {})).keyName).toBe("Rusty Key");
    const k = [...w.map.values()][0];
    expect(k._source.flags[M].broken).toBe(true);
    expect(w.rec().data.flags[M].unlocked).toBe(true);
    // Unlocked: the broken key is no longer needed.
    expect((await w.call("handleOpen", {})).keyName).toBeNull();
  });

  it("a failed unlock write never costs the key; a failed key rule locks the bag again", async () => {
    const opening = { ...defaultOpening(), key, then: "consume", once: true };
    const w = world({ opening, keys: [{ name: "Rusty Key" }] });
    const update = w.scene.update;
    w.scene.update = async () => { throw new Error("server refused"); };
    await expect(w.call("handleOpen", {})).rejects.toThrow();
    expect([...w.map.values()].map((d) => d.name)).toEqual(["Rusty Key"]);
    w.scene.update = update;
    const b = world({ opening: { ...opening, then: "break" }, keys: [{ name: "Rusty Key" }] });
    const k = [...b.map.values()][0];
    k.update = async () => { throw new Error("server refused"); };
    await expect(b.call("handleOpen", {})).rejects.toThrow();
    expect(b.rec().data.flags[M].unlocked).toBe(false);
  });

  it("two quick opens of a key-locked bag use up one key (opens of one bag run one after another)", async () => {
    const opening = { ...defaultOpening(), key, then: "consume", once: true };
    const w = world({ opening, keys: [{ name: "Rusty Key" }, { name: "Rusty Key" }] });
    const [a, b] = await Promise.all([w.call("handleOpen", {}), w.call("handleOpen", {})]);
    expect([a.keyName, b.keyName]).toEqual(["Rusty Key", null]);
    expect([...w.map.values()].map((d) => d.name)).toEqual(["Rusty Key"]);
  });

  it("a key can be used up or turn into another item", async () => {
    const used = world({ opening: { ...defaultOpening(), key, then: "consume" }, keys: [{ name: "Rusty Key" }] });
    await used.call("handleOpen", {});
    expect(used.map.size).toBe(0);
    const turned = world({ opening: { ...defaultOpening(), key, then: "turn", turnInto: { uuid: "Item.bent", name: "Bent Key" } }, keys: [{ name: "Rusty Key" }] });
    await turned.call("handleOpen", {});
    expect([...turned.map.values()].map((d) => d.name)).toEqual(["Bent Key"]);
  });

  it("GM only refuses players; the GM always opens", async () => {
    const opening = { ...defaultOpening(), who: "gm", key };
    await expect(world({ opening }).call("handleOpen", {})).rejects.toThrow("gm-only");
    expect((await world({ opening, gm: true, near: false }).call("handleOpen", {})).keyName).toBeNull();
  });

  it("a bag dropped on the scene and picked up again keeps everything inside (owner bug 2026-11-12)", async () => {
    const w = world({ gm: true });
    const bag = w.addItem("Pack", { flags: { [M]: { item: rules({ storage: { compartments: [defaultCompartment("c1", "Main", 3, 2)] } }) } } });
    const gem = w.addItem("Gem");
    expect((await w.inventory.moveToBag(w.actor, gem.id, bag.id)).ok).toBe(true);
    const drop = await w.loot.handlers.handleDrop({ payload: { sceneId: "s", actorUuid: "Actor.a", itemId: bag.id, point: { x: 600, y: 450 } }, senderId: "u" });
    expect(w.map.size).toBe(0);
    const onGround = w.scene._source.flags[M].loot.items[drop.recordId];
    expect(packedOf(onGround.data).map((c) => c.data.name)).toEqual(["Gem"]);
    await w.loot.handlers.handlePickup({ payload: { sceneId: "s", actorUuid: "Actor.a", recordId: drop.recordId }, senderId: "u" });
    expect([...w.map.values()].map((d) => d.name).sort()).toEqual(["Gem", "Pack"]);
    const back = [...w.map.values()].find((d) => d.name === "Gem");
    expect(w.actor._source.flags[M].inventory.bags[back.id].bag).toBe([...w.map.values()].find((d) => d.name === "Pack").id);
  });

  it("a ground item stowed in a ground bag, dropped out again, and a sidebar item copied in: one write each, nothing lost", async () => {
    const w = world();
    await w.call("handleOpen", {});
    const rope = makeRecord({ id: "rope", data: { name: "Rope", system: { quantity: 1 }, flags: {} }, quantity: 1, point: { x: 550, y: 450 }, size: 100, at: 1 });
    w.scene._source.flags[M].loot.items.rope = rope;
    await w.call("handleStow", { itemRecordId: "rope" });
    const items = () => w.scene._source.flags[M].loot.items;
    expect(items().rope).toBeUndefined();
    expect(packedOf(w.rec().data).map((c) => c.data.name).sort()).toEqual(["Gem", "Rope"]);
    const ropeEntry = packedOf(w.rec().data).find((c) => c.data.name === "Rope");
    const out = await w.call("handleDropOut", { entryId: ropeEntry.id, point: { x: 700, y: 450 } });
    expect(items()[out.recordId].name).toBe("Rope");
    expect(packedOf(w.rec().data).map((c) => c.data.name)).toEqual(["Gem"]);
    // Copying a sidebar item in is the GM's tool (tests/inventory-safety covers the GM path).
    await expect(w.call("handlePlaceWorld", { itemUuid: "Item.bent" })).rejects.toThrow("not-allowed");
    expect(packedOf(w.rec().data).map((c) => c.data.name)).toEqual(["Gem"]);
  });

  it("a GM-locked ground bag stays shut for players (open, take, put, move, stow, drop out); the GM still uses it", async () => {
    const w = world();
    await w.call("handleOpen", {});
    w.scene._source.flags[M].loot.items.chest = { ...w.rec(), locked: true };
    await expect(w.call("handleOpen", {})).rejects.toThrow("locked");
    await expect(w.call("handleTake", { entryId: "g" })).rejects.toThrow("locked");
    await expect(w.call("handleDropOut", { entryId: "g" })).rejects.toThrow("locked");
    const rope = w.addItem("Rope");
    await expect(w.call("handlePut", { itemId: rope.id })).rejects.toThrow("locked");
    await expect(w.call("handleShift", { entryId: "g", target: { comp: "c1", x: 2, y: 1, rot: 0 } })).rejects.toThrow("locked");
    const items = () => w.scene._source.flags[M].loot.items;
    items().coin = makeRecord({ id: "coin", data: { name: "Coin", system: { quantity: 1 }, flags: {} }, quantity: 1, point: { x: 550, y: 450 }, size: 100, at: 1 });
    await expect(w.call("handleStow", { itemRecordId: "coin" })).rejects.toThrow("locked");
    expect(w.map.get(rope.id)).toBeTruthy();
    expect(packedOf(w.rec().data).map((c) => [c.data.name, c.place.x])).toEqual([["Gem", 0]]);
    expect(packedOf(w.rec().data).map((c) => c.data.name)).toEqual(["Gem"]);
    const gm = world({ gm: true });
    gm.scene._source.flags[M].loot.items.chest = { ...gm.rec(), locked: true };
    expect((await gm.call("handleOpen", {})).name).toBe("Chest");
  });

  it("a player can't stow a locked or for-sale ground item (same rules as picking it up)", async () => {
    const w = world();
    await w.call("handleOpen", {});
    const items = () => w.scene._source.flags[M].loot.items;
    items().rope = { ...makeRecord({ id: "rope", data: { name: "Rope", system: { quantity: 1 }, flags: {} }, quantity: 1, point: { x: 550, y: 450 }, size: 100, at: 1 }), locked: true };
    await expect(w.call("handleStow", { itemRecordId: "rope" })).rejects.toThrow("locked");
    items().rope = { ...items().rope, locked: false };
    w.loot.setSaleCheck((_s, r) => r.id === "rope");
    await expect(w.call("handleStow", { itemRecordId: "rope" })).rejects.toThrow("for-sale");
    expect(items().rope).toBeDefined();
    expect(packedOf(w.rec().data).map((c) => c.data.name)).toEqual(["Gem"]);
  });
});
