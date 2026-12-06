import { describe, it, expect } from "vitest";
import { planMerge } from "../src/core/inventory/plans.mjs";

describe("planMerge refuses an amount that is not a positive whole number", () => {
  const a = { id: "a", stackKey: "arrow", quantity: 7 };
  const b = { id: "b", stackKey: "arrow", quantity: 6, maxStack: 10 };
  it("negative, zero, NaN, fractions are refused", () => {
    for (const amount of [-3, 0, Number.NaN, 1.5, Infinity]) expect(planMerge(a, b, amount)).toEqual({ ok: false, reason: "bad-amount" });
  });
  it("a valid amount still merges, capped by room and source", () => {
    expect(planMerge(a, b, 2)).toEqual({ ok: true, moved: 2, targetQty: 8, sourceQty: 5 });
    expect(planMerge(a, b)).toEqual({ ok: true, moved: 4, targetQty: 10, sourceQty: 3 });
  });
});
