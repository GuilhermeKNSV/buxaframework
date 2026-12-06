import { describe, it, expect } from "vitest";
import { createWriteGateway } from "../src/services/write-gateway.mjs";
import { createInventory } from "../src/services/inventory.mjs";
import { createEquipment } from "../src/services/equipment.mjs";
import { defaultInventoryConfig } from "../src/core/inventory/board.mjs";
import { defaultEquipmentLayout } from "../src/core/equipment/layout.mjs";
import { ITEM_RULES_VERSION, defaultItemRules } from "../src/core/items/rules.mjs";
import { makeDoc, silentLogger, ForcedDeletion } from "./stubs.mjs";

const M = "buxaframework";
let seq = 0;
const wearable = (types, extra = {}) => ({ [M]: { item: { ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION, equip: { enabled: true, any: false, types }, ...extra } } });

function setup({ failEquipped = false, cancelEquipped = false } = {}) {
  const logger = silentLogger();
  const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger });
  const actor = makeDoc({ flags: {} }, { uuid: "Actor.a" });
  const map = new Map();
  actor.items = { get: (id) => map.get(id), [Symbol.iterator]: () => map.values() };
  const addItem = (name, flags = {}, system = {}) => {
    const id = `e${++seq}`;
    const doc = makeDoc({ system: { quantity: 1, ...system }, flags }, { uuid: `Actor.a.Item.${id}` });
    Object.assign(doc, { id, name, img: "" });
    if (failEquipped) {
      const orig = doc.update.bind(doc);
      doc.update = async (changes, ...rest) => { if (changes?.system?.equipped !== undefined) throw new Error("refused"); return orig(changes, ...rest); };
    }
    if (cancelEquipped) {
      const orig = doc.update.bind(doc);
      doc.update = async (changes, ...rest) => (changes?.system?.equipped !== undefined ? undefined : orig(changes, ...rest));
    }
    map.set(id, doc);
    return doc;
  };
  const cfg = { ...defaultInventoryConfig(), mode: "simple", slots: 8 };
  const inventory = createInventory({ gateway, getConfig: () => cfg, getLayout: defaultEquipmentLayout, levelOf: () => 5, docs: { create: async () => [], remove: async () => {} }, logger });
  const equipment = createEquipment({ gateway, inventory, logger });
  return { actor, inventory, equipment, addItem, map };
}

describe("equipment service", () => {
  it("equip and take off: one placements write plus native equipped, both ways (R7, I11)", async () => {
    const { actor, inventory, equipment, addItem, map } = setup();
    const sword = addItem("Sword", wearable(["weapon"]));
    await inventory.move(actor, sword.id, { slot: 2 });
    const r = await equipment.autoEquip(actor, sword.id);
    expect(r.ok).toBe(true);
    expect(map.get(sword.id)._source.system.equipped).toBe(true);
    expect(actor._source.flags[M].inventory.equip[sword.id]).toEqual({ slot: "weapon-1", pos: 0 });
    expect(inventory.board(actor).placed.some((p) => p.id === sword.id)).toBe(false);
    expect((await equipment.unequip(actor, sword.id)).ok).toBe(true);
    expect(map.get(sword.id)._source.system.equipped).toBe(false);
    expect(inventory.board(actor).placed.some((p) => p.id === sword.id)).toBe(true);
    expect(equipment.drift(actor)).toEqual([]);
  });
  it("a failed native update rolls the placements back", async () => {
    const { actor, equipment, addItem } = setup({ failEquipped: true });
    const sword = addItem("Sword", wearable(["weapon"]));
    const r = await equipment.autoEquip(actor, sword.id);
    expect(r).toMatchObject({ ok: false, reason: "write-failed" });
    expect(actor._source.flags[M]?.inventory?.equip?.[sword.id]).toBeUndefined();
  });
  it("a native update a preUpdate hook cancelled rolls the placements back too", async () => {
    const { actor, equipment, addItem } = setup({ cancelEquipped: true });
    const sword = addItem("Sword", wearable(["weapon"]));
    const r = await equipment.autoEquip(actor, sword.id);
    expect(r).toMatchObject({ ok: false, reason: "write-failed" });
    expect(actor._source.flags[M]?.inventory?.equip?.[sword.id]).toBeUndefined();
  });
  it("an item deleted while the equip runs is skipped, not a reason to roll the equip back", async () => {
    const { actor, equipment, addItem, map } = setup();
    const axe = addItem("Axe", wearable(["weapon"]));
    const sword = addItem("Sword", wearable(["weapon"]));
    expect((await equipment.equip(actor, axe.id, "weapon-1", 0)).ok).toBe(true);
    const plain = actor.update;
    actor.update = (data, o) => { map.delete(axe.id); actor.update = plain; return plain(data, o); };
    const r = await equipment.equip(actor, sword.id, "weapon-1", 0);
    expect(r.ok).toBe(true);
    expect(actor._source.flags[M].inventory.equip[sword.id]).toEqual({ slot: "weapon-1", pos: 0 });
    expect(map.get(sword.id)._source.system.equipped).toBe(true);
  });
  it("items dnd5e marked equipped before M5 are reported, not silently changed", async () => {
    const { actor, equipment, addItem, map } = setup();
    const old = addItem("Old armor", {}, { equipped: true });
    const sword = addItem("Sword", wearable(["weapon"]));
    await equipment.autoEquip(actor, sword.id);
    expect(map.get(old.id)._source.system.equipped).toBe(true);
    expect(equipment.drift(actor)).toEqual([{ id: old.id, equipped: false }]);
  });
  it("a loadout button changes which weapon counts as equipped", async () => {
    const { actor, equipment, addItem, map } = setup();
    const a = addItem("Sword", wearable(["weapon"]));
    const b = addItem("Bow", wearable(["weapon"]));
    await equipment.equip(actor, a.id, "weapon-1", 0);
    await equipment.equip(actor, b.id, "weapon-1", 1);
    expect([a, b].map((d) => Boolean(map.get(d.id)._source.system.equipped))).toEqual([true, false]);
    await equipment.cycle(actor, "weapon-1", 1);
    expect([a, b].map((d) => Boolean(map.get(d.id)._source.system.equipped))).toEqual([false, true]);
  });
  it("pushOut goes through the GM route like every other equipment write", async () => {
    const calls = [];
    const inventory = { routed: (op, actor, payload) => { calls.push({ op, payload }); return { ok: true, moved: [] }; }, onShared: () => {} };
    const equipment = createEquipment({ gateway: {}, inventory, logger: silentLogger() });
    const res = await equipment.pushOut({ uuid: "Actor.party" });
    expect(res).toEqual({ ok: true, moved: [] });
    expect(calls).toEqual([{ op: "equipment.run", payload: { kind: "pushOut", args: [] } }]);
  });
});
