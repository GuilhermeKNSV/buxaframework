import { describe, it, expect } from "vitest";
import { buildShapeView, addCell, removeCell, artStyle } from "../src/ui/apps/shape-context.mjs";
import { isConnected } from "../src/core/inventory/geometry.mjs";
import { readItemRules, defaultItemRules } from "../src/core/items/rules.mjs";

const L = (k) => k;
const F = (k, d) => `${d.w}x${d.h}:${d.n}`;
const view = (draft) => buildShapeView(draft, { img: "x.webp", rarityColor: "red", localize: L, format: F });

describe("shape painter", () => {
  it("an item with no shape is one cell with four places to grow", () => {
    const v = view({});
    expect(v.paint.cells).toHaveLength(1);
    expect(v.paint.candidates).toHaveLength(4);
    expect(v.paint.sizeText).toBe("1x1:1");
    expect(v.stack.on).toBe(false);
  });

  it("adding left of the shape shifts it back to the origin", () => {
    expect(addCell([[0, 0]], [-1, 0])).toEqual([[0, 0], [1, 0]]);
  });

  it("never adds a cell that does not touch the shape", () => {
    expect(addCell([[0, 0]], [2, 0])).toEqual([[0, 0]]);
  });

  it("refuses removals that split or empty the shape", () => {
    expect(removeCell([[0, 0], [1, 0], [2, 0]], [1, 0], isConnected).refused).toBe(true);
    expect(removeCell([[0, 0]], [0, 0], isConnected).refused).toBe(true);
    expect(removeCell([[0, 0], [1, 0], [2, 0]], [0, 0], isConnected)).toEqual({ shape: [[0, 0], [1, 0]], refused: false });
  });

  it("offers no cell that would make the shape wider than 10", () => {
    const row = Array.from({ length: 10 }, (_, i) => [i, 0]);
    const v = view({ shape: row });
    expect(v.paint.candidates.every((c) => c.x >= 0 && c.x < 10)).toBe(true);
  });

  it("art transform is centred and applies size and turn", () => {
    expect(artStyle(null)).toBe("translate(calc(-50% + 0%), calc(-50% + 0%)) rotate(0deg) scale(1)");
    expect(artStyle({ scale: 150, rot: -8, x: 5, y: -4 })).toContain("rotate(-8deg) scale(1.5)");
  });
});

describe("item rules: art and stack", () => {
  const base = defaultItemRules();
  it("keeps a valid art transform and stack", () => {
    const r = readItemRules({ ...base, art: { scale: 105, rot: -8, x: 0, y: -4 }, stack: { key: "stkAbcd1234", max: 20 } });
    expect(r?.art).toEqual({ scale: 105, rot: -8, x: 0, y: -4 });
    expect(r?.stack.max).toBe(20);
  });
  it("rejects an art transform out of range", () => {
    expect(readItemRules({ ...base, art: { scale: 500, rot: 0, x: 0, y: 0 } })).toBeNull();
  });
});
