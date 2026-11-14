import { describe, it, expect } from "vitest";
import { fitBar } from "../src/ui/hotbar/hotbar-fit.mjs";

describe("hotbar keeps clear of the chat (owner 2026-11-14)", () => {
  it("stays in the middle of the screen when it fits there", () => {
    expect(fitBar({ width: 800, screen: 1920, left: 0, right: 1620 })).toEqual({ x: 960, fit: 1 });
  });
  it("slides left when the chat box would be under it", () => {
    const r = fitBar({ width: 900, screen: 1600, left: 0, right: 1250, margin: 12 });
    expect(r.fit).toBe(1);
    expect(r.x + 450).toBeLessThanOrEqual(1238);
  });
  it("slides right off the players list", () => {
    const r = fitBar({ width: 600, screen: 1000, left: 300, right: 1000, margin: 10 });
    expect(r.x - 300).toBeGreaterThanOrEqual(310);
  });
  it("shrinks only when the free space is too small, never below half", () => {
    const r = fitBar({ width: 1000, screen: 1000, left: 100, right: 900, margin: 10 });
    expect(r).toEqual({ x: 500, fit: 0.78 });
    expect(fitBar({ width: 4000, screen: 1000, left: 0, right: 1000 }).fit).toBe(0.5);
  });
});
