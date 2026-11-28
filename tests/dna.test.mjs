// ADR 0017 / board 86 (owner 2026-11-28): Special Fields and DNA, phase 1 core.
import { describe, it, expect } from "vitest";
import { readDna, setActive, forget, activeIds, canSwitch, dnaGate, fits, validateDnaRules, tabVisible, DNA_VERSION } from "../src/core/dna/dna.mjs";
import { stripForKind } from "../src/core/skills/skills.mjs";

const rules = { human: { kind: "dna", dna: { fields: ["race"] } }, wolf: { kind: "dna", dna: { fields: ["race", "subrace"] } }, sword: { kind: "dna", dna: { fields: ["class"] } } };
const rulesOf = (id) => rules[id];
const empty = () => readDna({ schemaVersion: DNA_VERSION });

describe("DNA core", () => {
  it("reads safely: broken or unversioned data is empty", () => {
    expect(readDna(null).active).toEqual({});
    expect(readDna({ active: { race: "x" } }).active).toEqual({});
    expect(readDna({ schemaVersion: DNA_VERSION, active: { race: "human", "bad id!": "x", class: 5 } }).active).toEqual({ race: "human" });
  });
  it("a field takes only DNA that fits it; a DNA is active in one field at a time", () => {
    expect(setActive(empty(), "class", "human", { rulesOf })).toMatchObject({ ok: false, reason: "does-not-fit" });
    let d = setActive(empty(), "race", "wolf", { rulesOf }).dna;
    d = setActive(d, "subrace", "wolf", { rulesOf }).dna;
    expect(d.active).toEqual({ subrace: "wolf" });
    d = setActive(d, "race", "human", { rulesOf }).dna;
    expect(setActive(d, "race", null).dna.active).toEqual({ subrace: "wolf" });
  });
  it("owning is not using: only active, still-owned DNA count", () => {
    const d = setActive(empty(), "race", "human", { rulesOf }).dna;
    expect([...activeIds(d, ["human", "wolf"])]).toEqual(["human"]);
    expect(activeIds(d, ["wolf"]).size).toBe(0);
    expect(dnaGate("dna", "wolf", activeIds(d, ["human", "wolf"]))).toEqual({ skip: true, equipped: false });
    expect(dnaGate("dna", "human", activeIds(d, ["human"]))).toEqual({ skip: false, equipped: true });
    expect(dnaGate("item", "sword", new Set())).toEqual({ skip: false, equipped: false });
  });
  it("forgetting a DNA empties its field and its sources", () => {
    const d = { ...setActive(empty(), "race", "wolf", { rulesOf }).dna, sources: { wolf: [{ id: "s", kind: "gm" }] } };
    expect(forget(d, "wolf")).toMatchObject({ active: {}, sources: {} });
  });
  it("who may switch a field, and who sees the tab", () => {
    expect(canSwitch({ switch: "player" }, { isGM: false, isOwner: true })).toBe(true);
    expect(canSwitch({ switch: "gm" }, { isGM: false, isOwner: true })).toBe(false);
    expect(canSwitch({ switch: "effect" }, { isGM: false, isOwner: true })).toBe(false);
    expect(canSwitch({ switch: "effect" }, { isGM: true })).toBe(true);
    expect(tabVisible("gm", false)).toBe(false);
    expect(tabVisible("gm", true)).toBe(true);
  });
  it("rules: fields it fits are checked; a kind switch away from DNA drops them", () => {
    const errs = [];
    validateDnaRules({ dna: { fields: ["race", "race"] } }, (f, m) => errs.push(`${f}: ${m}`));
    expect(errs).toEqual(["dna.fields: a field is picked twice"]);
    expect(fits(rules.wolf, "subrace")).toBe(true);
    expect(stripForKind({ kind: "item", dna: { fields: ["race"] } }).dna).toBeUndefined();
    expect(stripForKind({ kind: "dna", dna: { fields: ["race"] }, storage: {} })).toEqual({ kind: "dna", dna: { fields: ["race"] } });
  });
});
