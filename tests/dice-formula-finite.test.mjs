import { describe, it, expect } from "vitest";
import { resolveDice } from "../src/core/items/dice.mjs";

describe("a Fixed formula that overflows is 0, like calculated values", () => {
  const stats = { attributes: {}, proficiencies: {}, formula: { resolve: () => 1e308, nameOf: () => "Huge" } };
  const entry = { kind: "fixed", useFormula: true, formula: "{a:for} * {a:for}", modifier: { kind: "none" }, bonus: 0 };
  it("clamps Infinity to 0", () => {
    const r = resolveDice(entry, stats);
    expect(r).toMatchObject({ known: true, flat: 0, roll: "0", min: 0, max: 0 });
    expect(resolveDice({ ...entry, formula: "0 - {a:for} * {a:for}" }, stats).flat).toBe(0);
  });
});
