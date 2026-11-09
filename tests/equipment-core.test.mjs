import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { defaultEquipmentLayout, normalizeEquipmentLayout, outOfRange, minTabSize, newSlotId } from "../src/core/equipment/layout.mjs";
import { equipModelOf } from "../src/core/equipment/item-rules.mjs";
import { readEquipment, qualify } from "../src/core/equipment/state.mjs";
import { evaluate, planEquip, planUnequip, planCycle, planSwitchAll, planAutoEquip, planPushOut } from "../src/core/equipment/plans.mjs";
import { defaultInventoryConfig, emptyPlacements, readBoard } from "../src/core/inventory/board.mjs";
import { validateItemRules, defaultItemRules } from "../src/core/items/rules.mjs";

// A fixed test layout (the legacy 8 slots on 12 × 7), independent of the shipped default.
const S = (id, type, size, capacity, x, y) => ({ id, type, label: type.toUpperCase(), size, capacity, tab: "main", x, y, color: "#344052", bg: "", hidden: false });
const layout = { schemaVersion: 1, snap: true, tabs: [{ id: "main", label: "Main", cols: 12, rows: 7 }], slots: [
  S("weapon-1", "weapon", "long", 2, 1, 1), S("offhand-1", "offhand", "long", 2, 10, 1), S("helmet-1", "helmet", "wide", 1, 5, 0),
  S("chestplate-1", "chestplate", "large", 1, 5, 1), S("gloves-1", "gloves", "small", 1, 3, 2), S("belt-1", "belt", "wide", 1, 5, 3),
  S("pants-1", "pants", "wide", 1, 5, 4), S("boots-1", "boots", "wide", 1, 7, 4)] };
const item = (id, rules = {}, extra = {}) => ({ id, name: id, shape: [[0, 0]], quantity: 1, nativeEquipped: false, ...equipModelOf(rules), ...extra });
const sword = item("sword", { equip: { enabled: true, any: false, types: ["weapon"] } }, { shape: [[0, 0], [0, 1], [0, 2]] });
const axe = item("axe", { equip: { enabled: true, any: false, types: ["weapon"] } });
const belt = item("belt", { equip: { enabled: true, any: false, types: ["belt"] }, grants: { cells: 5, unlocks: ["ring-9"] } });
const ring = item("ring", { equip: { enabled: true, any: false, types: ["ring"] } });
const crown = item("crown", { equip: { enabled: true, any: true, types: [] }, requirement: { level: 8 } });
const rock = item("rock");
const withRing = { ...layout, slots: [...layout.slots, { id: "ring-9", type: "ring", label: "RING", size: "small", capacity: 1, tab: "main", x: 3, y: 4, color: "#344052", bg: "", hidden: true }] };
const simple = { ...defaultInventoryConfig(), mode: "simple", slots: 10 };
const complex = { ...defaultInventoryConfig(), mode: "complex", columns: 5, rows: 2 };
const ctxOf = (items, placements, extra = {}) => ({ layout: withRing, cfg: simple, items, placements, level: 5, ...extra });
const pl = (over = {}) => ({ ...emptyPlacements(), ...over });

describe("layout", () => {
  it("default is valid; errors name the field; nothing moved", () => {
    expect(normalizeEquipmentLayout(defaultEquipmentLayout()).errors).toEqual([]);
    expect(normalizeEquipmentLayout(layout).errors).toEqual([]);
    expect(outOfRange(defaultEquipmentLayout())).toEqual([]);
    const bad = { ...layout, slots: [...layout.slots, { ...layout.slots[0] }] };
    expect(normalizeEquipmentLayout(bad).errors.some((e) => e.startsWith("slots.8.id"))).toBe(true);
    expect(normalizeEquipmentLayout({ ...layout, tabs: [{ id: "main", label: "Main", cols: 30, rows: 7 }] }).errors).toEqual(["tabs.0.cols: 4 to 24 columns"]);
    expect(normalizeEquipmentLayout({ ...layout, slots: [{ ...layout.slots[0], x: 1.03 }] }).errors.some((e) => e.includes("1/20"))).toBe(true);
  });
  it("flags slots outside a shrunk tab; min size; new ids never reuse", () => {
    const small = { ...layout, tabs: [{ id: "main", label: "Main", cols: 9, rows: 4 }] };
    expect(outOfRange(small).sort()).toEqual(["boots-1", "offhand-1", "pants-1"]);
    expect(minTabSize(layout, "main")).toEqual({ cols: 11, rows: 5 });
    expect(newSlotId(layout, "weapon")).toBe("weapon-2");
  });
  it("item equip rules validate", () => {
    const r = { ...defaultItemRules(), equip: { enabled: true, any: false, types: ["weapon", "weapon"] }, grants: { cells: 400, unlocks: [] } };
    const errs = validateItemRules(r);
    expect(errs.some((e) => e.startsWith("equip.types"))).toBe(true);
    expect(errs.some((e) => e.startsWith("grants.cells"))).toBe(true);
  });
});

describe("default slots from the dnd5e type", () => {
  it("weapons to the hands, armor to the body, rings, potions; Buxa rules override; off stays off", () => {
    expect(equipModelOf(null, { type: "weapon" }).equip).toEqual({ any: false, types: ["weapon", "offhand"] });
    expect(equipModelOf({}, { type: "equipment", subtype: "heavy" }).equip.types).toEqual(["chestplate"]);
    expect(equipModelOf({}, { type: "equipment", subtype: "ring" }).equip.types).toEqual(["ring"]);
    expect(equipModelOf({}, { type: "consumable", subtype: "potion" }).equip.types).toEqual(["potion"]);
    expect(equipModelOf({}, { type: "equipment", subtype: "wondrous" }).equip).toEqual({ any: true, types: [] });
    expect(equipModelOf({}, { type: "loot" }).equip).toBeNull();
    expect(equipModelOf({ equip: { enabled: false, any: false, types: [] } }, { type: "weapon" }).equip).toBeNull();
    expect(equipModelOf({ equip: { enabled: true, any: false, types: ["belt"] } }, { type: "weapon" }).equip.types).toEqual(["belt"]);
  });
});

describe("state", () => {
  it("only the active loadout counts; hidden slots need an unlock; bad positions go to recovery", () => {
    const p = pl({ equip: { sword: { slot: "weapon-1", pos: 0 }, axe: { slot: "weapon-1", pos: 1 }, ring: { slot: "ring-9", pos: 0 }, rock: { slot: "nope", pos: 0 } }, active: { "weapon-1": 1 } });
    const s = readEquipment(withRing, [sword, axe, ring, rock], p, { level: 5 });
    expect([...s.equipped]).toEqual(["axe"]);
    expect(s.recovery).toEqual(expect.arrayContaining([{ id: "ring", slot: "ring-9", reason: "locked" }, { id: "rock", slot: "nope", reason: "no-slot" }]));
    const s2 = readEquipment(withRing, [sword, axe, ring, belt], { ...p, equip: { ...p.equip, belt: { slot: "belt-1", pos: 0 } } }, { level: 5 });
    expect(s2.unlocked.has("ring-9")).toBe(true);
    expect(s2.equipped.has("ring")).toBe(true);
    expect(s2.bonus).toBe(5);
  });
  it("level gate and type gate", () => {
    const helm = layout.slots.find((s) => s.type === "helmet");
    expect(qualify(crown, helm, { level: 5 })).toEqual({ ok: false, reason: "level", need: 8 });
    expect(qualify(crown, helm, { level: 8 }).ok).toBe(true);
    expect(qualify(sword, helm).reason).toBe("wrong-type");
    expect(qualify(rock, helm).reason).toBe("not-equippable");
  });
  it("bonus cells: Simple adds slots, Complex adds a partial row with the rest blocked (D5)", () => {
    const b = readBoard(complex, [], emptyPlacements(), { bonus: 3 });
    expect([b.rows, b.capacity, b.blocked.size]).toEqual([3, 13, 2]);
    expect(readBoard(simple, [], emptyPlacements(), { bonus: 4 }).capacity).toBe(14);
  });
});

describe("plans", () => {
  it("equip from the grid syncs native equipped; swap sends the old item back where the new one was", () => {
    const ctx = ctxOf([sword, axe], pl({ slots: { sword: 3 }, equip: { axe: { slot: "weapon-1", pos: 0 } } }), { items: [sword, { ...axe, nativeEquipped: true }] });
    const r = planEquip(ctx, "sword", { slot: "weapon-1", pos: 0 });
    expect(r.ok).toBe(true);
    expect(r.placements.equip.sword).toEqual({ slot: "weapon-1", pos: 0 });
    expect(r.placements.slots.axe).toBe(3);
    expect(r.displaced).toBe("axe");
    expect(r.sync).toEqual(expect.arrayContaining([{ id: "sword", equipped: true }, { id: "axe", equipped: false }]));
  });
  it("refuses a swap when the old item has nowhere to go (never silently overflows)", () => {
    const full = { ...simple, slots: 1 };
    const big = { ...axe };
    const ctx = { ...ctxOf([sword, big], pl({ equip: { sword: { slot: "weapon-1", pos: 0 } } })), cfg: full };
    // axe is in the overflow (no placement); equipping it displaces the sword: the grid has one free slot → ok
    expect(planEquip(ctx, "axe", { slot: "weapon-1", pos: 0 }).ok).toBe(true);
    const ctx2 = { ...ctxOf([sword, big, rock], pl({ slots: { rock: 0 }, equip: { sword: { slot: "weapon-1", pos: 0 } } })), cfg: full };
    expect(planEquip(ctx2, "axe", { slot: "weapon-1", pos: 0 })).toMatchObject({ ok: false, reason: "no-room" });
  });
  it("taking off a bonus-cell belt is refused while items would be outside (R10)", () => {
    const tight = { ...simple, slots: 2 };
    const items = [belt, rock, axe, ring];
    const ctx = { ...ctxOf(items, pl({ slots: { rock: 0, axe: 1, ring: 6 }, equip: { belt: { slot: "belt-1", pos: 0 } } })), cfg: tight };
    const r = planUnequip(ctx, "belt");
    expect(r).toMatchObject({ ok: false });
    expect(["no-room", "grid-shrinks"]).toContain(r.reason);
  });
  it("loadout buttons switch one slot; the swap key moves every loadout slot; auto-equip uses the active position first", () => {
    const ctx = ctxOf([sword, axe], pl({ slots: { axe: 2 }, equip: { sword: { slot: "weapon-1", pos: 0 } } }));
    const a = planAutoEquip(ctx, "axe");
    expect(a.ok).toBe(true);
    expect(a.placements.equip.axe).toEqual({ slot: "weapon-1", pos: 1 });
    expect(a.sync.some((x) => x.id === "axe")).toBe(false);
    const c = planCycle({ ...ctx, items: [{ ...sword, nativeEquipped: true }, axe], placements: a.placements }, "weapon-1", 1);
    expect(c.sync).toEqual(expect.arrayContaining([{ id: "sword", equipped: false }, { id: "axe", equipped: true }]));
    expect(c.placements.active).toMatchObject({ "weapon-1": 1, "offhand-1": 0 });
    expect(planCycle(ctx, "weapon-1", 5).reason).toBe("bad-position");
    const all = planSwitchAll({ ...ctx, placements: a.placements });
    expect(all.placements.active).toMatchObject({ "weapon-1": 1, "offhand-1": 1 });
    expect(planAutoEquip(ctxOf([crown], pl()), "crown")).toMatchObject({ ok: false, reason: "level" });
    expect(planAutoEquip(ctxOf([rock], pl()), "rock").reason).toBe("not-equippable");
  });
  it("push out items that no longer qualify (R38); locked slots keep theirs (R9)", () => {
    const ctx = ctxOf([crown, ring], pl({ equip: { crown: { slot: "helmet-1", pos: 0 }, ring: { slot: "ring-9", pos: 0 } } }));
    const r = planPushOut(ctx);
    expect(r.moved).toEqual([{ id: "crown", reason: "level" }]);
    expect(r.placements.equip.ring).toBeTruthy();
    expect(Number.isInteger(r.placements.slots.crown)).toBe(true);
  });
});

describe("property: equipment round trips never lose items (I4, I7, I11, I12)", () => {
  const pool = [sword, axe, belt, ring, crown, rock, item("gem"), item("cape", { equip: { enabled: true, any: true, types: [] } })];
  const ops = fc.array(fc.record({ kind: fc.constantFrom("equip", "auto", "unequip", "set"), id: fc.constantFrom(...pool.map((i) => i.id)), slot: fc.constantFrom(...withRing.slots.map((s) => s.id)), pos: fc.integer({ min: 0, max: 2 }) }), { maxLength: 30 });
  for (const cfg of [simple, complex]) {
    it(`${cfg.mode} board`, () => {
      fc.assert(fc.property(ops, fc.integer({ min: 5, max: 9 }), (list, level) => {
        let items = pool.map((i) => ({ ...i }));
        let placements = pl();
        for (const op of list) {
          const ctx = { layout: withRing, cfg, items, placements, level };
          const r = op.kind === "equip" ? planEquip(ctx, op.id, { slot: op.slot, pos: op.pos })
            : op.kind === "auto" ? planAutoEquip(ctx, op.id)
              : op.kind === "unequip" ? planUnequip(ctx, op.id) : planCycle(ctx, op.slot, op.pos);
          if (!r.ok) continue;
          const before = evaluate(ctx, placements);
          placements = r.placements;
          for (const s of r.sync) items = items.map((i) => (i.id === s.id ? { ...i, nativeEquipped: s.equipped } : i));
          const { state, board } = evaluate({ ...ctx, items, placements }, placements);
          // never both worn and on the grid; one item per position
          for (const id of Object.keys(placements.equip)) expect(placements.cells[id] ?? placements.slots[id]).toBeUndefined();
          const seen = new Set();
          for (const p of Object.values(placements.equip)) { const k = `${p.slot}:${p.pos}`; expect(seen.has(k)).toBe(false); seen.add(k); }
          // nothing that was on the grid fell outside it
          const was = new Set(before.board.placed.map((p) => p.id));
          expect(board.overflow.filter((o) => was.has(o.id) && o.reason === "outside")).toEqual([]);
          // native equipped == effective
          for (const i of items) expect(Boolean(i.nativeEquipped)).toBe(state.equipped.has(i.id));
          // every item is somewhere: worn, placed or waiting
          for (const i of items) expect(state.worn.has(i.id) || board.placed.some((p) => p.id === i.id) || board.overflow.some((o) => o.id === i.id)).toBe(true);
        }
      }), { numRuns: 150 });
    });
  }
});
