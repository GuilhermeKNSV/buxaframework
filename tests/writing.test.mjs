import { describe, it, expect } from "vitest";
import { readDescription, lineLook, decorationsAt, typeLabelOf, colorCss, descriptionOf, descriptionLook, validateLineStyle } from "../src/core/items/writing.mjs";
import { resolveDice } from "../src/core/items/dice.mjs";
import { validateItemRules, defaultItemRules } from "../src/core/items/rules.mjs";

const rules = (extra) => ({ ...defaultItemRules(), ...extra });
const modular = (pieces) => rules({ description: { mode: "modular", text: "", pieces } });
const piece = (id, text, discovery, join = "space", reveal) => ({ id, text, discovery, join, ...(reveal ? { reveal } : {}) });

describe("description (items R65)", () => {
  it("older items use their flavor text as a Standard description", () => {
    expect(descriptionOf(rules({ flavor: "Old words." }))).toEqual({ mode: "standard", text: "Old words.", pieces: [], look: "plain" });
  });
  it("a description is plain unless the quote look is picked (owner 2026-12-05)", () => {
    expect(descriptionLook(rules({ description: { mode: "standard", text: "Short.", pieces: [] } }))).toBe("plain");
    expect(descriptionLook(rules({ description: { mode: "standard", text: "Short.", pieces: [], look: "quote" } }))).toBe("quote");
    expect(validateItemRules(rules({ description: { mode: "standard", text: "x", pieces: [], look: "wavy" } })).some((e) => e.startsWith("description.look"))).toBe(true);
  });
  it("Off shows nothing; Standard shows its text", () => {
    expect(readDescription(rules({ description: { mode: "off", text: "x", pieces: [] } }), false)).toEqual([]);
    expect(readDescription(rules({ description: { mode: "standard", text: "One text.", pieces: [] } }), false).map((p) => p.text)).toEqual(["One text."]);
  });
  it("players: revealed pieces show their after-reveal text, locked their public text, hidden and GM-only nothing", () => {
    const r = modular([piece("a", "Public A.", "revealed", "space", "Revealed A."), piece("b", "Public B.", "locked", "newline", "Secret B."), piece("c", "C", "hidden"), piece("d", "D", "gmOnly")]);
    const parts = readDescription(r, false);
    expect(parts.map((p) => [p.sep, p.text, p.locked])).toEqual([["", "Revealed A.", false], ["\n", "Public B.", true]]);
  });
  it("the GM sees every piece as revealed, GM-only marked", () => {
    const r = modular([piece("a", "A", "hidden", "space", "A!"), piece("d", "D", "gmOnly", "direct")]);
    expect(readDescription(r, true).map((p) => [p.sep, p.text, p.gmOnly])).toEqual([["", "A!", false], ["", "D", true]]);
  });
  it("validates pieces", () => {
    const errors = validateItemRules(modular([{ id: "a", text: "x", discovery: "maybe", join: "comma" }]));
    expect(errors.some((e) => e.startsWith("description.pieces.0.discovery"))).toBe(true);
    expect(errors.some((e) => e.startsWith("description.pieces.0.join"))).toBe(true);
  });
});

describe("line look (items R66, R89)", () => {
  const style = { label: "Intelligence", icon: "star", color: "rarity:epic", reveal: { label: "Mind of the Storm", color: "item", icon: "bolt" } };
  it("revealed lines use the after-reveal look", () => {
    expect(lineLook(style, "revealed", false)).toEqual({ show: true, label: "Mind of the Storm", icon: "bolt", color: "var(--c)", form: null, glyph: null, title: null, paint: null, size: null, glow: null });
  });
  it("locked lines keep label and icon but never their colour", () => {
    expect(lineLook(style, "locked", false)).toEqual({ show: true, label: "Intelligence", icon: "star", color: null, form: null, glyph: null, title: null, paint: null, size: null, glow: null });
  });
  it("show on item can be switched off", () => {
    expect(lineLook({ show: false }, "revealed", false).show).toBe(false);
  });
  it("only #rrggbb custom colours reach a style", () => {
    expect(colorCss("#ff0000")).toBe("#ff0000");
    expect(colorCss("red;background:url(x)")).toBeNull();
    const errors = validateItemRules(rules({ increases: [{ id: "i", target: { kind: "attribute", key: "str", field: "value" }, mode: "flat", value: 1, activation: "equipped", discovery: "revealed", style: { color: "red" } }] }));
    expect(errors.some((e) => e.startsWith("increases.0.style.color"))).toBe(true);
  });
});

describe("decorations (items R68) and type label (R64, R91)", () => {
  it("symbols repeat their glyph; each place gets its own list", () => {
    const r = rules({ decorations: [{ id: "a", kind: "symbols", glyph: "✦", count: 3, place: "afterDice", color: "neutral" }, { id: "b", kind: "divider", place: "beforeDice", color: "item" }] });
    expect(decorationsAt(r, "afterDice")[0].text).toBe("✦ ✦ ✦");
    expect(decorationsAt(r, "beforeDice")[0].color).toBe("var(--c)");
    expect(validateItemRules(rules({ decorations: [{ id: "x", kind: "symbols", glyph: "✦", count: 13, place: "afterDice" }] })).length).toBe(1);
  });
  it("the type label can be switched off and is up to 48 characters", () => {
    expect(typeLabelOf(rules({ typeLabel: "Gauntlet", typeLabelOn: false }))).toBe("");
    expect(validateItemRules(rules({ typeLabel: "x".repeat(48) }))).toEqual([]);
    expect(validateItemRules(rules({ typeLabel: "x".repeat(49) })).length).toBe(1);
  });
});

describe("tidy dice text (items R92)", () => {
  const dice = (extra) => ({ mode: "fixed", count: 2, faces: 6, modifier: { kind: "none" }, bonus: 0, ...extra });
  it("NdF + B, no + 0, one sign", () => {
    expect(resolveDice(dice({ bonus: 3 }), null).formula).toBe("2d6 + 3");
    expect(resolveDice(dice({ bonus: -2 }), null).formula).toBe("2d6 − 2");
    expect(resolveDice(dice({}), null).formula).toBe("2d6");
  });
  it("a missing count shows ?dF; an unresolved modifier is added by name", () => {
    expect(resolveDice(dice({ mode: "attribute", countFrom: "str" }), null).formula).toBe("?d6");
    expect(resolveDice(dice({ modifier: { kind: "attribute", key: "dex" }, bonus: 1 }), null, { modifierName: "Dexterity" }).formula).toBe("2d6 + Dexterity + 1");
  });
  it("0 dice show the flat number", () => {
    expect(resolveDice(dice({ count: 0, bonus: 4 }), null).formula).toBe("4");
  });
});

describe("dice look (board 102)", () => {
  it("keeps a line's own paint, size and glow, and rejects unknown values", () => {
    expect(lineLook({ paint: "line", size: "big", glow: "on" }, "revealed", false)).toMatchObject({ paint: "line", size: "big", glow: "on" });
    expect(lineLook({ paint: "rainbow", size: 3 }, "revealed", false)).toMatchObject({ paint: null, size: null, glow: null });
    const errs = [];
    validateLineStyle({ paint: "rainbow", size: "huge", glow: true }, "dice.0.style", (f) => errs.push(f));
    expect(errs).toEqual(["dice.0.style.paint", "dice.0.style.size", "dice.0.style.glow"]);
  });
});
