import { describe, it, expect } from "vitest";
import fc from "fast-check";
import {
  defaultCompartment, validateStorage, modeOf, readBags, compartmentBoard, planIntoCompartment, planFirstFit,
  contentsOf, canHold, withoutBags
} from "../src/core/storage/storage.mjs";

const errs = (s) => { const out = []; validateStorage(s, (f, m) => out.push(`${f}: ${m}`)); return out; };
const item = (id, shape = [[0, 0]]) => ({ id, name: id, shape, quantity: 1 });

describe("storage rules (R12–R14, R48)", () => {
  it("a full rectangle is valid; shapes must be in one piece, inside the box, never empty", () => {
    expect(errs({ compartments: [defaultCompartment("a", "Main", 3, 2)] })).toEqual([]);
    const holed = { ...defaultCompartment("b", "Pocket", 3, 2), mask: [[1, 0], [2, 0], [0, 1], [1, 1], [2, 1]] };
    expect(errs({ compartments: [holed] })).toEqual([]);
    expect(errs({ compartments: [{ ...holed, mask: [] }] })[0]).toMatch(/mask/);
    expect(errs({ compartments: [{ ...holed, mask: [[0, 0], [2, 1]] }] })[0]).toMatch(/one piece/);
    expect(errs({ compartments: [{ ...holed, mask: [[5, 5]] }] })[0]).toMatch(/inside/);
    expect(errs({ compartments: [defaultCompartment("a"), defaultCompartment("a")] })[0]).toMatch(/unique id/);
    expect(errs({ compartments: Array.from({ length: 13 }, (_, i) => defaultCompartment(`c${i}`)) })[0]).toMatch(/up to 12/);
  });
  it("'like the inventory' follows the holder's mode", () => {
    expect(modeOf({ mode: "follow" }, "complex")).toBe("complex");
    expect(modeOf({ mode: "follow" }, "simple")).toBe("simple");
    expect(modeOf({ mode: "simple" }, "complex")).toBe("simple");
  });
  it("malformed bag placements are ignored, never misread", () => {
    expect(readBags({ a: { bag: "b", comp: "c", x: 0, y: 1, rot: 90 }, z: { bag: 1 }, q: "x" })).toEqual({ a: { bag: "b", comp: "c", x: 0, y: 1, rot: 90 } });
  });
});

describe("compartment boards (R13, R14, R22, R46)", () => {
  const pocket = { ...defaultCompartment("p", "Pocket", 3, 2), mask: [[1, 0], [2, 0], [0, 1], [1, 1], [2, 1]] };
  it("complex: real shapes, holes block; simple: one cell each and holes count as taken", () => {
    const bags = { a: { bag: "B", comp: "p", x: 1, y: 0, rot: 0 } };
    const cx = compartmentBoard(pocket, "complex", [item("a", [[0, 0], [1, 0]])], bags);
    expect(cx.placed.map((p) => p.id)).toEqual(["a"]);
    expect(cx.capacity).toBe(5);
    // The hole at 0,0 refuses a placement there.
    expect(planIntoCompartment(cx, bags, item("n"), { x: 0, y: 0, rot: 0 }, "B")).toMatchObject({ ok: false, reason: "outside" });
    const sm = compartmentBoard(pocket, "simple", [item("a", [[0, 0], [1, 0]])], bags);
    expect(sm.placed[0].shape).toEqual([[0, 0]]);
    expect(planIntoCompartment(sm, bags, item("n"), { slot: 0 }, "B")).toMatchObject({ ok: false });
    expect(planIntoCompartment(sm, bags, item("n"), { slot: 3 }, "B")).toMatchObject({ ok: true, bags: { n: { bag: "B", comp: "p", x: 0, y: 1 } } });
  });
  it("a shrunk compartment keeps items: they wait in the recovery strip", () => {
    const bags = { a: { bag: "B", comp: "p", x: 2, y: 1, rot: 0 } };
    const small = { ...defaultCompartment("p", "Pocket", 2, 1) };
    const b = compartmentBoard(small, "complex", [item("a")], bags);
    expect(b.placed).toEqual([]);
    expect(b.overflow.map((o) => [o.id, o.reason])).toEqual([["a", "outside"]]);
  });
  it("dropping on the bag: the first compartment that fits wins; a full bag refuses", () => {
    const one = defaultCompartment("one", "Vial", 1, 1);
    const two = defaultCompartment("two", "Main", 2, 2);
    const bags = { full: { bag: "B", comp: "one", x: 0, y: 0, rot: 0 } };
    const boards = [compartmentBoard(one, "complex", [item("full")], bags), compartmentBoard(two, "complex", [], bags)];
    const r = planFirstFit(boards, bags, item("n", [[0, 0], [0, 1]]), "B");
    expect(r).toMatchObject({ ok: true });
    expect(r.bags.n).toMatchObject({ bag: "B", comp: "two" });
    expect(planFirstFit([boards[0]], bags, item("n"), "B")).toEqual({ ok: false, reason: "bag-full" });
  });
});

describe("bags inside bags (R17, R19)", () => {
  const bags = { pouch: { bag: "pack", comp: "m", x: 0, y: 0, rot: 0 }, coin: { bag: "pouch", comp: "m", x: 0, y: 0, rot: 0 }, rope: { bag: "pack", comp: "m", x: 1, y: 0, rot: 0 } };
  it("everything inside, at any depth, moves with the bag", () => {
    expect(contentsOf(bags, "pack").sort()).toEqual(["coin", "pouch", "rope"]);
    expect(contentsOf(bags, "pouch")).toEqual(["coin"]);
  });
  it("a bag never goes into itself or into anything inside it", () => {
    expect(canHold(bags, "pack", "pack")).toBe(false);
    expect(canHold(bags, "pouch", "pack")).toBe(false);
    expect(canHold(bags, "coin", "pack")).toBe(false);
    expect(canHold(bags, "pack", "other")).toBe(true);
    expect(withoutBags(bags, ["rope"])).not.toHaveProperty("rope");
  });
  it("property: any accepted chain of moves never makes a cycle", () => {
    fc.assert(fc.property(fc.array(fc.tuple(fc.integer({ min: 0, max: 7 }), fc.integer({ min: 0, max: 7 })), { maxLength: 40 }), (moves) => {
      let b = {};
      for (const [who, into] of moves) {
        if (canHold(b, `i${into}`, `i${who}`)) b = { ...b, [`i${who}`]: { bag: `i${into}`, comp: "m", x: 0, y: 0, rot: 0 } };
      }
      for (const id of Object.keys(b)) {
        const seen = new Set();
        for (let p = id; b[p]; p = b[p].bag) { expect(seen.has(p)).toBe(false); seen.add(p); }
      }
    }));
  });
  it("property: moving items into compartments never places two items on one cell", () => {
    fc.assert(fc.property(fc.array(fc.tuple(fc.integer({ min: 0, max: 5 }), fc.integer({ min: 0, max: 3 }), fc.integer({ min: 0, max: 2 })), { maxLength: 30 }), (moves) => {
      const comp = defaultCompartment("m", "Main", 4, 3);
      let b = {};
      const items = Array.from({ length: 6 }, (_, i) => item(`i${i}`, i % 2 ? [[0, 0], [1, 0]] : [[0, 0]]));
      for (const [who, x, y] of moves) {
        const inside = items.filter((it) => b[it.id]);
        const board = compartmentBoard(comp, "complex", inside, b);
        const r = planIntoCompartment(board, b, items[who], { x, y, rot: 0 }, "B");
        if (r.ok) b = r.bags;
      }
      const board = compartmentBoard(comp, "complex", items.filter((it) => b[it.id]), b);
      expect(board.overflow).toEqual([]);
    }));
  });
});

import { storageRows } from "../src/ui/sheets/item-sheet-extras.mjs";
describe("storage lines on the sheet and hover (R27, R49)", () => {
  it("counts painted cells, names compartments, adds what wearing it gives", () => {
    const en = { "BUXA.Store.TipRow": "{name} · {n} slots · {w} × {h}", "BUXA.Store.TipNth": "Compartment {n}", "BUXA.Store.TipBag": "Storage", "BUXA.Store.TipCells": "+{n} inventory cells while equipped", "BUXA.Store.TipUnlocks": "Unlocks {n} hidden slots while equipped" };
    const F = (k, d) => en[k].replace(/\{(\w+)\}/g, (_, x) => d[x]);
    const holed = { ...defaultCompartment("p", "", 3, 2), mask: [[1, 0], [2, 0], [0, 1], [1, 1], [2, 1]] };
    const rows = storageRows({ storage: { compartments: [defaultCompartment("v", "Vials", 6, 1), holed] }, grants: { cells: 5, unlocks: ["a", "b"] } }, { localize: (k) => en[k], format: F });
    expect(rows.map((r) => r.text)).toEqual(["Vials · 6 slots · 6 × 1", "Compartment 2 · 5 slots · 3 × 2", "+5 inventory cells while equipped", "Unlocks 2 hidden slots while equipped"]);
    expect(storageRows({}, { localize: (k) => k, format: F })).toEqual([]);
  });
});
