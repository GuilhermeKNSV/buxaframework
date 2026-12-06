import { describe, it, expect } from "vitest";
import { parseFormula, evaluate } from "../src/core/formula/formula.mjs";

const run = (text) => {
  const p = parseFormula(text);
  if (!p.ok) throw new Error(p.message);
  return evaluate(p.ast, () => 0);
};

describe("decimal comma is a separator only inside min/max arguments", () => {
  it("still separates min/max arguments", () => {
    expect(run("min(1,5)")).toBe(1);
    expect(run("max(1,5, 2)")).toBe(5);
  });
  it("is a decimal after a closed min/max", () => {
    expect(run("max(1, 2) + 1,5")).toBe(3.5);
  });
  it("is a decimal inside one-value functions", () => {
    expect(run("floor(2,5)")).toBe(2);
    expect(run("round(0,5 * 4)")).toBe(2);
  });
  it("separates arguments of min nested in floor, decimal inside floor nested in max", () => {
    expect(run("floor(min(1,5))")).toBe(1);
    expect(run("max(floor(2,5), 1)")).toBe(2);
  });
});
