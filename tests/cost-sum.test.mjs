import { describe, it, expect } from "vitest";
import { costsShort, costShort, costParts } from "../src/core/items/roll-plan.mjs";

describe("costsShort adds costs on one resource before comparing", () => {
  const have = (v, max = 100) => () => ({ value: v, max });
  it("use cost 5 + roll cost 5 with 7 available is short", () => {
    const rules = { useCost: { resource: "mp", amount: 5 } };
    const parts = costParts(rules, [{ cost: { resource: "mp", amount: 5 } }]);
    expect(costsShort(parts, have(7))).toBe(true);
    expect(costsShort(parts, have(10))).toBe(false);
  });
  it("works each kind out like it is paid (percent of max rounded up, half)", () => {
    const parts = costParts({ useCost: { resource: "mp", kind: "max", amount: 5 } }, [{ cost: { resource: "mp", kind: "half" } }]);
    // 5% of 30 → 2, half of 6 → 3: 5 ≤ 6; half of 4 → 2: 4 ≤ 4; with max 60: 3 + 2 = 5 > 4.
    expect(costsShort(parts, have(6, 30))).toBe(false);
    expect(costsShort(parts, have(4, 30))).toBe(false);
    expect(costsShort(parts, have(4, 60))).toBe(true);
  });
  it("a replacing roll drops the use cost; rolls never block; other resources stay apart", () => {
    const rules = { useCost: { resource: "mp", amount: 5 } };
    expect(costsShort(costParts(rules, [{ cost: { resource: "mp", amount: 5, mode: "replace" } }]), have(7))).toBe(false);
    expect(costsShort(costParts(rules, [{ cost: { resource: "mp", kind: "roll", roll: "1d6" } }]), have(5))).toBe(false);
    expect(costsShort(costParts(rules, [{ cost: { resource: "st", amount: 5 } }]), have(7))).toBe(false);
    expect(costsShort(costParts({ useCost: { resource: "mp", amount: 1, need: 9 } }, []), have(7))).toBe(true);
    expect(costShort({ resource: "mp", amount: 8 }, { value: 7 })).toBe(true);
  });
});
