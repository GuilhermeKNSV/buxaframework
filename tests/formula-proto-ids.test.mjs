import { describe, it, expect } from "vitest";
import { evaluateCalculated } from "../src/core/formula/formula.mjs";

describe("evaluateCalculated with ids named like Object.prototype keys", () => {
  it("computes them instead of returning the inherited member", () => {
    const r = evaluateCalculated([{ id: "constructor", formula: "2 + 3" }, { id: "toString", formula: "{c:constructor} * 2" }], () => 0);
    expect(Object.hasOwn(r.values, "constructor")).toBe(true);
    expect(r.values.constructor).toBe(5);
    expect(r.values.toString).toBe(10);
  });
  it("an unknown prototype-named reference is 0", () => {
    const r = evaluateCalculated([{ id: "x", formula: "{c:valueOf} + 1" }], () => 0);
    expect(r.values.x).toBe(1);
  });
});
