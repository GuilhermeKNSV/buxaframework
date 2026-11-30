import { describe, it, expect } from "vitest";
import { normalizeVision, visionEdit, visionKindOf, sightPatch, visionValue } from "../src/core/scene/vision.mjs";

describe("default vision (owner 2026-11-30)", () => {
  it("keeps only valid numbers per kind; unknown versions fall back to nothing set", () => {
    expect(normalizeVision({ schemaVersion: 1, kinds: { player: { range: 60, angle: 400 }, boss: { range: "x" }, ghost: { range: 5 } } }).value.kinds).toEqual({ player: { range: 60, angle: null } });
    expect(normalizeVision({ schemaVersion: 9, kinds: { player: { range: 60 } } }).value.kinds).toEqual({});
    expect(normalizeVision(undefined).errors).toEqual([]);
  });
  it("edits one cell; blanking both removes the kind", () => {
    let v = visionEdit(undefined, "mob", "range", "30");
    expect(v.kinds.mob).toEqual({ range: 30, angle: null });
    v = visionEdit(v, "mob", "angle", "90");
    expect(v.kinds.mob).toEqual({ range: 30, angle: 90 });
    v = visionEdit(visionEdit(v, "mob", "range", ""), "mob", "angle", "");
    expect(v.kinds).toEqual({});
  });
  it("maps actors to kinds and builds a sight patch that turns vision on with a range", () => {
    expect(visionKindOf("character")).toBe("player");
    expect(visionKindOf("npc", "boss")).toBe("boss");
    expect(visionKindOf("npc", undefined)).toBe("npc");
    expect(visionKindOf("vehicle")).toBe(null);
    expect(sightPatch({ range: 60, angle: null })).toEqual({ range: 60, enabled: true });
    expect(sightPatch({ range: null, angle: 90 })).toEqual({ angle: 90 });
    expect(sightPatch({ range: null, angle: null })).toBe(null);
    expect(visionValue("angle", "0")).toBe(null);
  });
});
