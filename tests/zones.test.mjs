import { describe, it, expect } from "vitest";
import { readZone, linkPlan, enteredZones, leftZones, relativeOffset } from "../src/core/scene/zones.mjs";

const flag = (to, extra = {}) => ({ schemaVersion: 1, to, type: "ask", text: "", button: "", fade: false, ...extra });
const world = (zones) => new Map(Object.entries(zones).map(([id, z]) => [id, { zone: z ? readZone(z) : null }]));

describe("teleport zones (owner 2026-11-29)", () => {
  it("reads only known versions with a target", () => {
    expect(readZone(null)).toBeNull();
    expect(readZone({ schemaVersion: 2, to: "b" })).toBeNull();
    expect(readZone({ schemaVersion: 1, to: "" })).toBeNull();
    expect(readZone({ schemaVersion: 1, to: "b", type: "weird", fade: "yes" })).toEqual({ to: "b", type: "ask", text: "", button: "", fade: false });
  });
  it("linking sets both ways; a fresh partner copies the settings, an existing one keeps its own", () => {
    const next = flag("b", { text: "Up?" });
    expect(linkPlan(world({ a: null, b: null }), "a", next)).toEqual({ a: next, b: flag("a", { text: "Up?" }) });
    const keep = linkPlan(world({ a: null, b: flag("x", { type: "button", button: "Down" }), x: flag("b") }), "a", next);
    expect(keep.b).toEqual(flag("a", { type: "button", button: "Down" }));
    expect(keep).toHaveProperty("x", undefined); // x pointed back at b: unlinked
  });
  it("relinking or turning off frees the old partner", () => {
    const zones = world({ a: flag("b"), b: flag("a"), c: null });
    expect(linkPlan(zones, "a", undefined)).toEqual({ a: undefined, b: undefined });
    const re = linkPlan(zones, "a", flag("c"));
    expect(re.b).toBeUndefined();
    expect(re.c).toEqual(flag("a"));
  });
  it("entering and leaving", () => {
    expect(enteredZones(new Set(["a"]), new Set(["a", "b"]))).toEqual(["b"]);
    expect(leftZones(new Set(["a"]), new Set())).toEqual(["a"]);
    expect(enteredZones(new Set(["a"]), new Set(["a"]))).toEqual([]);
  });
  it("lands on the same spot of the other zone", () => {
    expect(relativeOffset({ x: 150, y: 125 }, { x: 100, y: 100, width: 100, height: 50 })).toEqual({ x: 0.5, y: 0.5 });
    expect(relativeOffset({ x: 999, y: 0 }, { x: 0, y: 0, width: 10, height: 10 })).toEqual({ x: 1, y: 0 });
  });
});
