import { describe, it, expect } from "vitest";
import { holdersOf, hasResource, validateHolders } from "../src/core/progression/holders.mjs";
import { defaultProgressionConfig, normalizeProgressionConfig } from "../src/core/progression/config.mjs";
import { addEntry } from "../src/core/progression/config-edit.mjs";
import { enabledResources, thingErrors, wantedThings } from "../src/core/items/things.mjs";

const sanity = (holders) => ({ id: "san", label: "Sanity", holders });

describe("who has a resource (owner 2026-11-23)", () => {
  it("Health and Mana start with everyone; a new resource starts with no one; an old one (no holders) stays everyone's", () => {
    const cfg = defaultProgressionConfig();
    expect(cfg.resources.map((r) => holdersOf(r).mode)).toEqual(["all", "all"]);
    const next = addEntry(cfg, "resources");
    expect(holdersOf(next.resources.at(-1)).mode).toBe("none");
    expect(holdersOf({ id: "old" }).mode).toBe("all");
    expect(normalizeProgressionConfig(next).errors).toEqual([]);
  });

  it("everyone / chosen actors / no one; an item or skill that enables it gives it; Health is always there", () => {
    expect(hasResource(sanity({ mode: "all", actors: [] }), "a1")).toBe(true);
    expect(hasResource(sanity({ mode: "some", actors: ["a1"] }), "a1")).toBe(true);
    expect(hasResource(sanity({ mode: "some", actors: ["a1"] }), "a2")).toBe(false);
    expect(hasResource(sanity({ mode: "none", actors: [] }), "a1")).toBe(false);
    expect(hasResource(sanity({ mode: "none", actors: [] }), "a1", new Set(["san"]))).toBe(true);
    expect(hasResource({ id: "hp", holders: { mode: "none", actors: [] } }, "a1")).toBe(true);
    const errs = [];
    validateHolders({ id: "hp", holders: { mode: "none", actors: [] } }, "resources[0]", (p, m) => errs.push(`${p}: ${m}`));
    expect(errs.join()).toMatch(/Health/);
  });

  it("'Enables resource' rows: worn or always, also on a given skill; nothing is made for them", () => {
    const spin = { id: "t1", kind: "resource", resource: "spin", activation: "equipped" };
    expect(thingErrors([spin], ["equipped", "passive"])).toEqual([]);
    expect(thingErrors([{ ...spin, resource: "" }], ["equipped", "passive"]).join()).toMatch(/resource/);
    expect([...enabledResources([{ things: [spin], equipped: true, quantity: 1 }])]).toEqual(["spin"]);
    expect([...enabledResources([{ things: [spin], equipped: false, quantity: 1 }])]).toEqual([]);
    expect([...enabledResources([{ things: [{ ...spin, activation: "passive" }], equipped: false, quantity: 1, given: true }])]).toEqual(["spin"]);
    expect(wantedThings([{ id: "i", things: [spin], equipped: true, quantity: 1 }])).toEqual([]);
  });
});
