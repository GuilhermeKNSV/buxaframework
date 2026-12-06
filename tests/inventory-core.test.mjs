import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { normalizeShape, validateShape, rotateShape, rotateCell, footprint, cellsFree, originFor } from "../src/core/inventory/geometry.mjs";
import { defaultInventoryConfig, normalizeInventoryConfig, readBoard, emptyPlacements, readPlacements } from "../src/core/inventory/board.mjs";
import { planMove, planMerge, canStack, findSpot, planReceive, planSplit, planJoin, sortItems, planAutoPack } from "../src/core/inventory/plans.mjs";

const L = [[0, 0], [0, 1], [0, 2], [1, 2]];
const item = (id, over = {}) => ({ id, name: id, quantity: 1, shape: [[0, 0]], ...over });
const complexCfg = { ...defaultInventoryConfig(), mode: "complex", columns: 6, rows: 4 };

describe("geometry", () => {
  it("normalises, rotates by quarter turns, and rejects other angles (R3, R4)", () => {
    expect(normalizeShape([[2, 3], [2, 4]])).toEqual([[0, 0], [0, 1]]);
    expect(rotateShape(L, 90)).toEqual([[0, 0], [1, 0], [2, 0], [0, 1]]);
    expect(() => rotateShape(L, 45)).toThrow(RangeError);
  });
  it("four quarter turns give the shape back", () => {
    fc.assert(fc.property(fc.array(fc.tuple(fc.integer({ min: 0, max: 4 }), fc.integer({ min: 0, max: 4 })), { minLength: 1, maxLength: 8 }), (cells) => {
      let s = normalizeShape(cells);
      for (let i = 0; i < 4; i++) s = rotateShape(s, 90);
      expect(s).toEqual(normalizeShape(cells));
    }));
  });
  it("rejects disconnected or oversized shapes (R22)", () => {
    expect(validateShape([[0, 0], [2, 0]])).toContain("shape: cells must touch each other");
    expect(validateShape(Array.from({ length: 11 }, (_, i) => [i, 0]))[0]).toMatch(/fits in 10/);
    expect(validateShape(L)).toEqual([]);
  });
  it("the grabbed cell stays under the pointer after rotating (R5)", () => {
    const grab = [0, 2];
    const turned = rotateCell(L, grab, 90);
    const pos = originFor([3, 1], turned);
    const cells = footprint(L, { ...pos, rot: 90 });
    expect(cells).toContainEqual([3, 1]);
  });
});

describe("board (pure reads, R19-R21)", () => {
  it("places valid items; overlaps, outside and missing placements go to overflow with a reason", () => {
    const pl = { ...emptyPlacements(), cells: { a: { x: 0, y: 0, rot: 0 }, b: { x: 0, y: 1, rot: 0 }, c: { x: 9, y: 0, rot: 0 } } };
    const b = readBoard(complexCfg, [item("a", { shape: L }), item("b"), item("c"), item("d")], pl);
    expect(b.placed.map((p) => p.id)).toEqual(["a"]);
    expect(b.overflow.map((o) => [o.id, o.reason])).toEqual([["b", "overlap"], ["c", "outside"], ["d", "new"]]);
    expect(b.used).toBe(4);
  });
  it("unknown placement data reads as empty, never guessed", () => {
    expect(readPlacements({ cells: { a: 1 } })).toEqual(emptyPlacements());
  });
  it("config limits are validated, not truncated (R30)", () => {
    expect(normalizeInventoryConfig({ columns: 50 }).errors).toContain("columns: 2 to 20");
  });
});

describe("plans", () => {
  const board = (items, pl, cfg = complexCfg) => readBoard(cfg, items, pl);
  it("a move onto another item is refused; nothing is displaced in Complex mode (R9)", () => {
    const items = [item("a"), item("b")];
    const pl = { ...emptyPlacements(), cells: { a: { x: 0, y: 0, rot: 0 }, b: { x: 1, y: 0, rot: 0 } } };
    expect(planMove(board(items, pl), pl, items[0], { x: 1, y: 0, rot: 0 })).toMatchObject({ ok: false, reason: "occupied", blocker: "b" });
    expect(planMove(board(items, pl), pl, items[0], { x: 5, y: 3, rot: 0 }).ok).toBe(true);
  });
  it("Simple mode swaps with the occupant (R10)", () => {
    const cfg = { ...defaultInventoryConfig(), slots: 20 };
    const items = [item("a"), item("b")];
    const pl = { ...emptyPlacements(), slots: { a: 0, b: 5 } };
    const r = planMove(readBoard(cfg, items, pl), pl, items[0], { slot: 5 });
    expect(r.placements.slots).toEqual({ a: 5, b: 0 });
  });
  it("stacks only with the same explicit key; fills up to the max (R12-R14)", () => {
    const a = item("a", { stackKey: "pot", quantity: 7, maxStack: 10 });
    const b = item("b", { stackKey: "pot", quantity: 6, maxStack: 10 });
    expect(planMerge(a, b)).toEqual({ ok: true, moved: 4, targetQty: 10, sourceQty: 3 });
    expect(canStack(a, item("c", { quantity: 1 }))).toBe(false);
    expect(canStack(a, { ...b, equipped: true })).toBe(false);
    // 2026-11-22: what a tree or an item gave, and a copy with evolution progress, never stack (no dupes on refund, no lost quests).
    expect(canStack(a, { ...b, given: true })).toBe(false);
    expect(canStack({ ...a, evolving: true }, b)).toBe(false);
    // A broken copy and a working copy stay apart; two broken copies still stack.
    expect(canStack(a, { ...b, broken: true })).toBe(false);
    expect(canStack({ ...a, broken: true }, { ...b, broken: true })).toBe(true);
  });
  it("arrivals land nearest the drop point, else first fit, else overflow (R20, R40)", () => {
    const pl = { ...emptyPlacements(), cells: { a: { x: 0, y: 0, rot: 0 } } };
    const b = board([item("a")], pl);
    expect(findSpot(b, item("n"), { prefer: { x: 4, y: 3 } })).toEqual({ x: 4, y: 3, rot: 0 });
    expect(findSpot(b, item("n"))).toEqual({ x: 1, y: 0, rot: 0 });
    const tooLong = item("t", { shape: Array.from({ length: 7 }, (_, i) => [0, i]) });
    expect(planReceive(board([], emptyPlacements()), emptyPlacements(), tooLong).overflow).toBe(true);
  });
  it("keeps the item's rotation and turns only when nothing else fits (R48)", () => {
    const cfg = { ...complexCfg, columns: 2, rows: 4 };
    const bar = item("bar", { shape: [[0, 0], [1, 0], [2, 0]] });
    expect(findSpot(readBoard(cfg, [], emptyPlacements()), bar, { rot: 0 })).toEqual({ x: 0, y: 0, rot: 90 });
  });
  it("split needs 2+, a valid amount and room (R15)", () => {
    const a = item("a", { quantity: 8, stackKey: "p" });
    const pl = { ...emptyPlacements(), cells: { a: { x: 0, y: 0, rot: 0 } } };
    expect(planSplit(board([a], pl), a, 3)).toMatchObject({ ok: true, newQty: 3, oldQty: 5 });
    expect(planSplit(board([a], pl), a, 8).reason).toBe("bad-amount");
  });
  it("joins partial stacks after a move (R38)", () => {
    const items = [item("m", { stackKey: "p", quantity: 5, maxStack: 10 }), item("x", { stackKey: "p", quantity: 8, maxStack: 10 }), item("y", { stackKey: "p", quantity: 9, maxStack: 10 })];
    expect(planJoin(items, "m")).toEqual([{ from: "m", to: "x", amount: 2 }, { from: "m", to: "y", amount: 1 }]);
  });
  it("sort ties break by name then id; auto-pack places in that order (R17)", () => {
    const items = [item("b", { name: "Axe", rarity: "rare" }), item("a", { name: "Axe", rarity: "common" }), item("c", { name: "Bow", rarity: "epic" })];
    expect(sortItems(items, "rarity").map((i) => i.id)).toEqual(["c", "b", "a"]);
    expect(planAutoPack(board(items, emptyPlacements()), items).placements.cells).toEqual({ a: { x: 0, y: 0, rot: 0 }, b: { x: 1, y: 0, rot: 0 }, c: { x: 2, y: 0, rot: 0 } });
  });
  it("one verdict for every footprint: legal drops never overlap (R7, I)", () => {
    fc.assert(fc.property(fc.array(fc.tuple(fc.integer({ min: 0, max: 5 }), fc.integer({ min: 0, max: 3 })), { maxLength: 15 }), (targets) => {
      let pl = emptyPlacements();
      const items = targets.map((_, i) => item(`i${i}`, { shape: i % 2 ? [[0, 0], [1, 0]] : [[0, 0]] }));
      targets.forEach(([x, y], i) => {
        const r = planMove(board(items, pl), pl, items[i], { x, y, rot: 0 });
        if (r.ok) pl = r.placements;
      });
      const b = board(items, pl);
      expect(b.overflow.filter((o) => o.reason === "overlap")).toEqual([]);
      expect(cellsFree(b, [[0, 0]]).ok || b.occupancy.has("0,0")).toBe(true);
    }));
  });
});

describe("cellEdges: one outline around a shape (owner feedback)", () => {
  it("draws borders only where no other cell touches", async () => {
    const { cellEdges } = await import("../src/core/inventory/geometry.mjs");
    // L: (0,0) (0,1) (0,2) (1,2)
    expect(cellEdges([[0, 0], [0, 1], [0, 2], [1, 2]])).toEqual(["1px 1px 0 1px", "0 1px 0 1px", "0 0 1px 1px", "1px 1px 1px 0"]);
    expect(cellEdges([[0, 0]])).toEqual(["1px 1px 1px 1px"]);
  });
});
