// Board 84 A (owner 2026-11-27): Configure lists what the item uses first; Find a setting.
import { describe, it, expect } from "vitest";
import { buildConfigNav, fnPartOf } from "../src/ui/apps/config-nav.mjs";
import { findSettings } from "../src/ui/apps/config-find.mjs";

const L = (k) => k.split(".").pop();
const F = (k, d) => `${k.split(".").pop()}:${Object.values(d).join(",")}`;
const base = { dice: [], increases: [], effects: [], stacks: [] };

describe("Configure list", () => {
  it("a plain item: only Overview is used; everything else is listed under Not used", () => {
    const v = buildConfigNav({ header: { kind: "Common Ring" } }, base, { L, F });
    expect(v.used.map((e) => e.tab)).toEqual(["overview"]);
    expect(v.unused.map((e) => e.tab)).toEqual(expect.arrayContaining(["fn-dice", "fn-bonuses", "fn-stacks", "fn-powers", "charges", "visuals"]));
  });
  it("used sections say what is set, singular and plural", () => {
    const v = buildConfigNav({ header: { kind: "Epic Gauntlet" }, charges: { limited: true, max: 3 } },
      { ...base, dice: [{ mode: "fixed", count: 2, faces: 6, label: "Lightning" }], effects: [{ id: "e" }], requirement: { level: 8 } }, { L, F });
    const by = Object.fromEntries(v.used.map((e) => [e.tab, e.sub]));
    expect(by["fn-dice"]).toBe("2d6 Lightning");
    expect(by["fn-powers"]).toBe("nLinesOne:1");
    expect(by.charges).toBe("nCharges:3");
    expect(by.overview).toContain("LevelShort:8");
  });
  it("a section with a problem is listed with the used ones, marked", () => {
    const v = buildConfigNav({}, base, { L, F, errors: { "dice.0.faces": "x" } });
    expect(v.used.find((e) => e.tab === "fn-dice")).toMatchObject({ err: true });
    expect(fnPartOf("fn-stacks")).toBe("stacks");
    expect(fnPartOf("charges")).toBe("all");
  });
});

describe("Find a setting", () => {
  const rows = [{ section: "Charges", label: "How many charges" }, { section: "Charges", label: "Recharge every N turns" }, { section: "Equipment", label: "Slot" }, { section: "Overview", label: "Name" }];
  it("every word must match, names starting with the word first; accents and case ignored", () => {
    expect(findSettings(rows, "charg").map((r) => r.label)).toEqual(["How many charges", "Recharge every N turns"]);
    expect(findSettings(rows, "slot")[0].section).toBe("Equipment");
    expect(findSettings(rows, "NÁME")[0].label).toBe("Name");
    expect(findSettings(rows, "")).toEqual([]);
  });
});
