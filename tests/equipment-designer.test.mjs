import { describe, it, expect } from "vitest";
import { defaultEquipmentLayout, normalizeEquipmentLayout } from "../src/core/equipment/layout.mjs";
import { addSlot, moveSlot, editSlot, copySlot, deleteSlot, addTab, editTab, deleteTab, snapTo } from "../src/core/equipment/designer.mjs";

const base = defaultEquipmentLayout();

describe("equipment layout designer", () => {
  it("snap: whole cells on, 1/20 steps off", () => {
    expect(snapTo(2.37, true)).toBe(2);
    expect(snapTo(2.37, false)).toBe(2.35);
    expect(snapTo(-3, false)).toBe(0);
  });
  it("adds a slot with its type's defaults at a free spot, never reusing ids", () => {
    const { layout, id } = addSlot(base, "ring", "main");
    expect(id).toBe("ring-3");
    const s = layout.slots.find((x) => x.id === id);
    expect(s).toMatchObject({ type: "ring", size: "small", capacity: 1, tab: "main" });
    expect(normalizeEquipmentLayout(layout).errors).toEqual([]);
    expect(base.slots.some((x) => x.id === "ring-3")).toBe(false);
  });
  it("moves inside the tab; copies get a new id; delete removes only that slot", () => {
    const moved = moveSlot(base, "belt-1", 30, 30);
    const belt = moved.slots.find((s) => s.id === "belt-1");
    expect([belt.x, belt.y]).toEqual([10, 8]);
    const { layout, id } = copySlot(base, "belt-1", 3, 3);
    expect(id).toBe("belt-2");
    expect(layout.slots.find((s) => s.id === id)).toMatchObject({ x: 3, y: 3, type: "belt" });
    expect(deleteSlot(layout, "belt-1").slots.some((s) => s.id === "belt-1")).toBe(false);
    expect(editSlot(base, "belt-1", { label: "WAIST", id: "hack" }).slots.find((s) => s.label === "WAIST").id).toBe("belt-1");
  });
  it("tabs: unique names, size never below their slots, last tab stays, delete takes its slots", () => {
    const { layout, id } = addTab(base);
    expect(layout.tabs.at(-1)).toMatchObject({ id, label: "Tab 2" });
    expect(editTab(base, "main", { cols: 4, rows: 1 }).tabs[0]).toMatchObject({ cols: 12, rows: 9 });
    expect(deleteTab(base, "main")).toBe(base);
    const withSlot = addSlot(layout, "ring", id).layout;
    expect(deleteTab(withSlot, id).slots.some((s) => s.tab === id)).toBe(false);
    expect(normalizeEquipmentLayout(editTab(layout, id, { label: "Main" })).errors.some((e) => e.includes("another tab"))).toBe(true);
  });
});

import { slotArtPlacement, slotArtOf, validateEquipArt } from "../src/core/equipment/art.mjs";
describe("pictures in slots (owner pick: diagonal)", () => {
  it("fit, fill and diagonal placements", () => {
    expect(slotArtPlacement("fit", null, 2, 4)).toMatchObject({ width: 92, height: 46, rot: 0 });
    expect(slotArtPlacement("fill", null, 2, 4)).toMatchObject({ width: 200, height: 100 });
    const d = slotArtPlacement("diagonal", null, 2, 4);
    expect(d.rot).toBe(-45);
    expect(slotArtPlacement("diagonal", null, 4, 2).rot).toBe(45);
    expect(slotArtPlacement("diagonal", null, 1, 1)).toMatchObject({ rot: 0, width: 92 });
    expect(slotArtPlacement("diagonal", { x: 10, y: -5, zoom: 1.5, rot: 15 }, 2, 4)).toMatchObject({ left: 60, top: 45, zoom: 1.5, rot: -30 });
  });
  it("item choice wins over the world default; adjustments per size; validation names the field", () => {
    expect(slotArtOf({ fill: "fit", sizes: { huge: { x: 0, y: 4, zoom: 1.35, rot: 0 } } }, "huge", "diagonal")).toEqual({ fill: "fit", adj: { x: 0, y: 4, zoom: 1.35, rot: 0 } });
    expect(slotArtOf(null, "small", "fill").fill).toBe("fill");
    const errs = [];
    validateEquipArt({ fill: "zoom", sizes: { giant: {}, huge: { x: 0, y: 0, zoom: 9, rot: 0 } } }, (f) => errs.push(f));
    expect(errs).toEqual(["equipArt.fill", "equipArt.sizes.giant", "equipArt.sizes.huge"]);
  });
});
describe("world diagonal only turns diagonal pictures", () => {
  it("armour and shields fit; weapons turn; an item's own diagonal always turns", () => {
    expect(slotArtOf(null, "huge", "diagonal", { weaponLike: false }).fill).toBe("fit");
    expect(slotArtOf(null, "huge", "diagonal", { weaponLike: true }).fill).toBe("diagonal");
    expect(slotArtOf({ fill: "diagonal" }, "huge", "fit", { weaponLike: false }).fill).toBe("diagonal");
  });
});
