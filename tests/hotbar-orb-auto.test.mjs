import { describe, it, expect } from "vitest";
import { defaultHotbar, readHotbar, applyAction } from "../src/core/hotbar/hotbar.mjs";

describe("hotbar bars: null and \"auto\" are the same choice", () => {
  it("a stored null, a missing or blank resource read as \"auto\", like the default", () => {
    const h = readHotbar({ schemaVersion: 1, orbs: [{ resource: null }, {}, { resource: "" }, { resource: "mp", show: false }] });
    expect(h.orbs.map((o) => o.resource)).toEqual(["auto", "auto", "auto", "mp"]);
    expect(readHotbar({ schemaVersion: 1 }).orbs).toEqual(defaultHotbar().orbs);
  });

  it("the orb action stores \"auto\" for null or a missing resource; ids and \"none\" are kept", () => {
    expect(applyAction(defaultHotbar(), { type: "orb", index: 0, resource: null }).value.orbs[0]).toEqual({ resource: "auto", show: true });
    expect(applyAction(defaultHotbar(), { type: "orb", index: 1 }).value.orbs[1].resource).toBe("auto");
    expect(applyAction(defaultHotbar(), { type: "orb", index: 2, resource: "none" }).value.orbs[2].resource).toBe("none");
    expect(applyAction(defaultHotbar(), { type: "orb", index: 3, resource: "hp" }).value.orbs[3].resource).toBe("hp");
  });
});
