import { describe, it, expect } from "vitest";
import { readBoard } from "../src/core/inventory/board.mjs";

const cfg = { mode: "simple", slots: 6, columns: 6, rows: 1, weight: { enabled: false, capacity: 0 } };
const item = (id) => ({ id, shape: [[0, 0], [1, 0]], weight: 0, quantity: 1 });

describe("NPC inventory: the simple grid (owner 2026-11-14)", () => {
  it("items with no square fill the first free squares, after the ones already placed", () => {
    const b = readBoard({ ...cfg, autoFill: true }, [item("a"), item("b"), item("c")], { slots: { b: 0 }, cells: { a: { x: 3, y: 0, rot: 0 } } });
    expect(b.overflow).toEqual([]);
    expect(Object.fromEntries(b.placed.map((p) => [p.id, p.slot]))).toEqual({ b: 0, a: 1, c: 2 });
    expect(b.placed.every((p) => p.cells.length === 1)).toBe(true);
  });
  it("players keep today's behaviour: a new item waits aside", () => {
    const b = readBoard(cfg, [item("a")], { slots: {}, cells: {} });
    expect(b.overflow.map((o) => o.id)).toEqual(["a"]);
  });
  it("a full NPC grid still leaves the rest aside", () => {
    const b = readBoard({ ...cfg, slots: 1, autoFill: true }, [item("a"), item("b")], { slots: {}, cells: {} });
    expect(b.placed).toHaveLength(1);
    expect(b.overflow).toHaveLength(1);
  });
});
