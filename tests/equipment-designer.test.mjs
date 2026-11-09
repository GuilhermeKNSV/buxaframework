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
