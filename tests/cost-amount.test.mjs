import { describe, it, expect } from "vitest";
import { costAmount, costShort, priceCosts } from "../src/core/items/roll-plan.mjs";

describe("costAmount / costShort (roll picker works out costs like the use pays them)", () => {
  const have = { value: 40, max: 100 };
  it("works out each kind", () => {
    expect(costAmount({ resource: "mp", amount: 5 }, have)).toBe(5);
    expect(costAmount({ resource: "mp", kind: "current", amount: 25 }, have)).toBe(10);
    expect(costAmount({ resource: "mp", kind: "max", amount: 50 }, have)).toBe(50);
    expect(costAmount({ resource: "mp", kind: "half" }, { value: 7, max: 10 })).toBe(4);
    expect(costAmount({ resource: "mp", kind: "roll", roll: "1d6" }, have)).toBeNull();
  });
  it("greys out only when the worked-out amount or the need is not met", () => {
    expect(costShort({ resource: "mp", kind: "max", amount: 50 }, have)).toBe(true);
    expect(costShort({ resource: "mp", kind: "current", amount: 100 }, have)).toBe(false);
    expect(costShort({ resource: "mp", kind: "half" }, have)).toBe(false);
    expect(costShort({ resource: "mp", kind: "roll", roll: "1d6" }, { value: 0, max: 10 })).toBe(false);
    expect(costShort({ resource: "mp", amount: 41 }, have)).toBe(true);
    expect(costShort({ resource: "mp", amount: 5, need: 50 }, have)).toBe(true);
    expect(costShort({ resource: "mp", amount: 0 }, { value: 0 })).toBe(false);
  });
  it("priceCosts still prices every kind the same way", async () => {
    const parts = [
      { resource: "mp", kind: "current", amount: 25 },
      { resource: "mp", kind: "flat", amount: 2 },
      { resource: "hp", kind: "roll", roll: "1d4" }
    ];
    const out = await priceCosts(parts, { have: () => have, rollTotal: async () => 3 });
    expect(out).toEqual([{ resource: "mp", amount: 12 }, { resource: "hp", amount: 3 }]);
  });
});
