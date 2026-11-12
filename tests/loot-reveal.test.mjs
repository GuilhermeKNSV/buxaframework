import { describe, it, expect } from "vitest";
import { NOTHING, afterRightClick, afterLeftClick } from "../src/core/loot/reveal.mjs";

describe("right-click reveal of ground items (owner 2026-11-12)", () => {
  it("right-click an item shows it alone; the empty map shows every item", () => {
    expect(afterRightClick(NOTHING, "a")).toEqual({ kind: "one", id: "a" });
    expect(afterRightClick(NOTHING, null)).toEqual({ kind: "all", id: null });
  });
  it("right-click again closes it, on the item or beside it: never a jump to every item", () => {
    const one = afterRightClick(NOTHING, "a");
    expect(afterRightClick(one, "a")).toBe(NOTHING);
    expect(afterRightClick(one, null)).toBe(NOTHING);
    expect(afterRightClick(afterRightClick(NOTHING, null), null)).toBe(NOTHING);
  });
  it("right-click another item moves to that item", () => {
    expect(afterRightClick({ kind: "one", id: "a" }, "b")).toEqual({ kind: "one", id: "b" });
    expect(afterRightClick({ kind: "all", id: null }, "b")).toEqual({ kind: "one", id: "b" });
  });
  it("a left-click anywhere but the shown item closes it", () => {
    const one = { kind: "one", id: "a" };
    expect(afterLeftClick(one, null)).toBe(NOTHING);
    expect(afterLeftClick(one, "b")).toBe(NOTHING);
    expect(afterLeftClick(one, "a")).toBe(one);
    expect(afterLeftClick({ kind: "all", id: null }, "a")).toBe(NOTHING);
    expect(afterLeftClick(NOTHING, null)).toBe(NOTHING);
  });
});
