import { describe, it, expect, vi } from "vitest";
import { isEquippedSource, equipUpdate, notWorn, EQUIP_MARK_VERSION } from "../src/core/equipment/equip-mark.mjs";
import { createProgression } from "../src/services/progression.mjs";
import { createWriteGateway } from "../src/services/write-gateway.mjs";
import { createEquipment } from "../src/services/equipment.mjs";
import { defaultProgressionConfig } from "../src/core/progression/config.mjs";
import { ITEM_RULES_VERSION, defaultItemRules } from "../src/core/items/rules.mjs";
import { drView } from "../src/ui/sheets/actor-sheet-context.mjs";
import { makeDoc, silentLogger, ForcedDeletion } from "./stubs.mjs";

const M = "buxaframework";
const mark = (on, v = EQUIP_MARK_VERSION) => ({ [M]: { equipMark: { schemaVersion: v, on } } });

describe("equipped items of any type (owner 2026-12-05: a Loot shirt in a slot gave nothing)", () => {
  it("a type with the native field uses it; Loot (no field) uses Buxa's mark", () => {
    expect(isEquippedSource({ system: { equipped: true } })).toBe(true);
    expect(isEquippedSource({ system: { equipped: false }, flags: mark(true) })).toBe(false);
    expect(isEquippedSource({ system: { quantity: 1 }, flags: mark(true) })).toBe(true);
    expect(isEquippedSource({ system: { quantity: 1 }, flags: mark(false) })).toBe(false);
    expect(isEquippedSource({ system: { quantity: 1 }, flags: mark(true, 99) })).toBe(false);
    expect(isEquippedSource({ system: { quantity: 1 } })).toBe(false);
    expect(isEquippedSource(undefined)).toBe(false);
  });

  it("equipping writes both the native field and the mark", () => {
    expect(equipUpdate(true)).toEqual({ system: { equipped: true }, flags: mark(true) });
  });

  it("a worn Loot item's equipped bonus counts", () => {
    const cfg = defaultProgressionConfig();
    const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger: silentLogger() });
    const shirt = { id: "s", uuid: "Actor.a.Item.s", name: "Cloth Shirt", _source: { system: { quantity: 1 }, flags: { ...mark(true), [M]: { ...mark(true)[M], item: { ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION,
      increases: [{ id: "i1", target: { kind: "stat", key: "damageReduction", field: "value" }, mode: "flat", value: 2, activation: "equipped", discovery: "revealed" }] } } } } };
    const actor = makeDoc({ system: { abilities: {}, attributes: { hp: { value: 10, max: 10 } } } });
    actor.items = [shirt];
    const svc = createProgression({ gateway, getConfig: () => cfg, getUser: () => ({ isGM: true }), now: () => 1, events: { emit() {} }, logger: silentLogger() });
    expect(svc.bonusFor(actor, "stat", "damageReduction").map((i) => i.value)).toEqual([2]);
    shirt._source.flags[M].equipMark.on = false;
    expect(svc.bonusFor(makeDoc({ system: {} }), "stat", "damageReduction")).toEqual([]);
  });

  it("startup marks worn items that have no native field; other drift is only counted", () => {
    const update = vi.fn(async () => ({ ok: true }));
    const items = new Map([["loot", { name: "Shirt", _source: { system: { quantity: 1 } } }], ["wpn", { name: "Sword", _source: { system: { equipped: false } } }]]);
    const inventory = { itemsOf: () => [{ id: "loot", nativeEquipped: false }, { id: "wpn", nativeEquipped: false }], equipment: () => ({ equipped: new Set(["loot", "wpn"]) }) };
    const eq = createEquipment({ gateway: { update }, inventory, logger: silentLogger() });
    expect(eq.repairMarks({ name: "Aria", items })).toBe(1);
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][1]).toEqual(equipUpdate(true));
  });
});

describe("damage reduction on the sheet", () => {
  const F = (k, d) => `${d.total}|${d.n}`;
  it("keeps the typed number and says what items and skills add", () => {
    expect(drView(true, 1, false, [{ mode: "flat", value: 2, discovery: "revealed" }], F)).toMatchObject({ value: 1, total: 3, extra: "3|+2" });
    expect(drView(true, 1, false, [], F)).toMatchObject({ value: 1, total: 1, extra: "" });
  });
});

describe("a copied item is not worn (owner 2026-12-05)", () => {
  it("a Loot item loses Buxa's mark and dnd5e's flag; other flags stay; the input is untouched", () => {
    const src = { name: "Cloth Shirt", type: "loot", system: { quantity: 2 }, flags: { buxaframework: { equipMark: { schemaVersion: 1, on: true }, item: { kind: "item" } }, core: { x: 1 } } };
    const out = notWorn(src, { quantity: 1 });
    expect(isEquippedSource(out)).toBe(false);
    expect(out.system).toEqual({ quantity: 1, equipped: false });
    expect(out.flags.buxaframework).toEqual({ item: { kind: "item" } });
    expect(out.flags.core).toEqual({ x: 1 });
    expect(src.flags.buxaframework.equipMark.on).toBe(true);
    // Once created as Loot, dnd5e drops system.equipped: only the mark is read, and it is gone.
    const { equipped: _drop, ...lootSystem } = out.system;
    expect(isEquippedSource({ ...out, system: lootSystem })).toBe(false);
  });

  it("a weapon without the mark just turns dnd5e's flag off", () => {
    const out = notWorn({ system: { equipped: true }, flags: {} });
    expect(out.system.equipped).toBe(false);
    expect(out.flags).toEqual({});
  });
});
