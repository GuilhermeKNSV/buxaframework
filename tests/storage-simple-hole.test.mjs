import { describe, it, expect } from "vitest";
import { compartmentBoard, planIntoCompartment } from "../src/core/storage/storage.mjs";

// A 3x1 simple compartment with a hole in the middle (mask leaves out 1,0 — mask need not be connected for this test).
const comp = { id: "c", label: "", cols: 3, rows: 1, mask: [[0, 0], [2, 0]], mode: "simple", look: { style: "item", border: true, background: true } };

describe("simple compartment: moving onto a hole in the shape", () => {
  it("refuses instead of throwing, for an item already inside", () => {
    const bags = { a: { bag: "bag", comp: "c", x: 0, y: 0, rot: 0 } };
    const board = compartmentBoard(comp, "simple", [{ id: "a", shape: [[0, 0]] }], bags);
    const r = planIntoCompartment(board, bags, { id: "a", shape: [[0, 0]] }, { slot: 1 }, "bag");
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("outside");
  });
  it("refuses for an item coming from outside", () => {
    const board = compartmentBoard(comp, "simple", [], {});
    const r = planIntoCompartment(board, {}, { id: "b", shape: [[0, 0]] }, { slot: 1 }, "bag");
    expect(r).toEqual({ ok: false, reason: "outside" });
  });
  it("still swaps with a real occupant", () => {
    const bags = { a: { bag: "bag", comp: "c", x: 0, y: 0, rot: 0 }, b: { bag: "bag", comp: "c", x: 2, y: 0, rot: 0 } };
    const items = [{ id: "a", shape: [[0, 0]] }, { id: "b", shape: [[0, 0]] }];
    const board = compartmentBoard(comp, "simple", items, bags);
    const r = planIntoCompartment(board, bags, items[0], { slot: 2 }, "bag");
    expect(r.ok).toBe(true);
    expect(r.swapped).toBe("b");
    expect(r.bags.b.x).toBe(0);
  });
});
