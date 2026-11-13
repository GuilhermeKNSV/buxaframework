import { describe, it, expect } from "vitest";
import { FIELDS, readField, sharedValue, MIXED, parseValues, patchFor, safeImagePath } from "../src/core/editor/doc-edit.mjs";

const field = (type, id) => FIELDS[type].find((f) => f.id === id);
const actor = (o = {}) => ({ name: "Bandit", img: "a.webp", prototypeToken: { width: 1, height: 1, disposition: -1, texture: { src: "t.webp", scaleX: 1, scaleY: 1 }, sight: { enabled: false, range: 0 }, light: { dim: 0, bright: 0, color: null }, ...o } });

describe("document editor: core (M11b, R13, R14, R39)", () => {
  it("reads fields and tells when the selection disagrees", () => {
    expect(readField(field("Actor", "size"), actor(), null)).toBe(1);
    const docs = [{ source: actor() }, { source: actor({ width: 2, height: 2 }) }];
    expect(sharedValue(field("Actor", "size"), docs)).toBe(MIXED);
    expect(sharedValue(field("Actor", "disposition"), docs)).toBe(-1);
  });
  it("only checked fields are parsed; a name is never batch-edited; bad values are errors", () => {
    const raw = { name: "X", size: "2", scale: "9", disposition: "1" };
    const r = parseValues("Actor", raw, new Set(["name", "size", "scale", "disposition"]), { batch: true });
    expect(r.values).toEqual({ size: 2, disposition: 1 });
    expect(r.errors).toEqual({ scale: true });
    expect(parseValues("Actor", raw, new Set(["name"]), { batch: false }).values).toEqual({ name: "X" });
  });
  it("writes only what changes; size and scale keep both sides together", () => {
    const p = patchFor("Actor", { size: 2, scale: 1, disposition: -1 }, actor(), null);
    expect(p).toEqual({ update: { "prototypeToken.width": 2, "prototypeToken.height": 2 }, rules: null });
    expect(patchFor("Actor", { disposition: -1 }, actor(), null)).toEqual({ update: null, rules: null });
  });
  it("item rules: rarity, stackable with a kept key, max, can be equipped", () => {
    const rules = { rarity: "common", stack: null };
    const p = patchFor("Item", { rarity: "epic", stackable: true, stackMax: 20, canEquip: true }, { name: "Gem" }, rules, { newKey: () => "stkABCDEFGH1234" });
    expect(p.rules).toEqual({ rarity: "epic", stack: { key: "stkABCDEFGH1234", max: 20 }, equip: { any: true, types: [], enabled: true } });
    const kept = patchFor("Item", { stackable: true }, {}, { stack: { key: "stkOLDKEY000000", max: 5 } });
    expect(kept.rules).toBeNull();
    expect(patchFor("Item", { stackable: false }, {}, { stack: { key: "k", max: 5 } }).rules.stack).toBeNull();
  });
  it("image paths: no traversal, URLs or control characters (R18)", () => {
    expect(safeImagePath("icons/svg/sword.svg")).toBe("icons/svg/sword.svg");
    for (const bad of ["../x.png", "icons/%2e%2e/x.png", "icons/%252e%252e/x.png", "https://evil/x.png", "//x/y.png", "a\u0000.png", "javascript:alert(1)", ""]) expect(safeImagePath(bad)).toBeUndefined();
  });
});

describe("document editor: fixes (bug hunt 2026-11-13)", () => {
  it("an emptied number box is an error, never 0", () => {
    const r = parseValues("Actor", { sightRange: "" }, new Set(["sightRange"]), { batch: true });
    expect(r.values).toEqual({});
    expect(r.errors).toEqual({ sightRange: true });
  });
});
