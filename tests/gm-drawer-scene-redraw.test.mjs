import { describe, it, expect } from "vitest";
import { touchesViewedScene } from "../src/ui/gm/gm-drawer.mjs";

describe("GM drawer Scene tab redraw", () => {
  it("redraws only for the viewed scene and its regions", () => {
    expect(touchesViewedScene("Scene", { id: "s1" }, "s1")).toBe(true);
    expect(touchesViewedScene("Scene", { id: "s2" }, "s1")).toBe(false);
    expect(touchesViewedScene("Region", { id: "r1", parent: { id: "s1" } }, "s1")).toBe(true);
    expect(touchesViewedScene("Region", { id: "r1", parent: { id: "s2" } }, "s1")).toBe(false);
    expect(touchesViewedScene("Region", { id: "r1" }, "s1")).toBe(false);
    expect(touchesViewedScene("Scene", { id: "s1" }, undefined)).toBe(false);
  });
});
