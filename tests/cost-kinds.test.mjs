import { describe, it, expect } from "vitest";
import { costParts, priceCosts, validateRollPlan, costText, paysSomething, unmetNeed } from "../src/core/items/roll-plan.mjs";

const have = (id) => ({ mp: { value: 30, max: 50 }, hp: { value: 7, max: 20 } })[id];
const price = (rules, chosen = [], total = 4) => priceCosts(costParts(rules, chosen), { have, rollTotal: async () => total });
const errs = (rules) => { const out = []; validateRollPlan(rules, (f, m) => out.push(`${f}: ${m}`)); return out; };

describe("use costs: number, % of now, % of total, half, roll (owner 2026-12-05)", () => {
  it("works each kind out from the user's resource, rounding up", async () => {
    expect(await price({ useCost: { resource: "mp", amount: 5 } })).toEqual([{ resource: "mp", amount: 5 }]);
    expect(await price({ useCost: { resource: "mp", kind: "current", amount: 10 } })).toEqual([{ resource: "mp", amount: 3 }]);
    expect(await price({ useCost: { resource: "mp", kind: "max", amount: 25 } })).toEqual([{ resource: "mp", amount: 13 }]);
    expect(await price({ useCost: { resource: "hp", kind: "half" } })).toEqual([{ resource: "hp", amount: 4 }]);
    expect(await price({ useCost: { resource: "mp", kind: "roll", roll: "1d6" } }, [], 5)).toEqual([{ resource: "mp", amount: 5 }]);
  });

  it("adds roll costs on top, or instead; same resource adds up", async () => {
    const cut = { cost: { resource: "mp", kind: "max", amount: 10 } };
    expect(await price({ useCost: { resource: "mp", amount: 2 } }, [cut])).toEqual([{ resource: "mp", amount: 7 }]);
    expect(await price({ useCost: { resource: "mp", amount: 2 } }, [{ cost: { ...cut.cost, mode: "replace" } }])).toEqual([{ resource: "mp", amount: 5 }]);
  });

  it("checks percent range and roll text", () => {
    expect(errs({ useCost: { resource: "mp", kind: "max", amount: 150 } })).toEqual(["useCost.amount: 0 to 100 %"]);
    expect(errs({ useCost: { resource: "mp", kind: "roll", roll: "lots" } })).toEqual(["useCost.roll: a roll like 1d6 or 2d4+1"]);
    expect(errs({ useCost: { resource: "mp", kind: "roll", roll: "2d4+1" } })).toEqual([]);
    expect(errs({ useCost: { resource: "", kind: "half" } })).toEqual(["useCost.resource: pick a resource"]);
    expect(errs({ useCost: { resource: "mp", kind: "twice" } })[0]).toMatch(/^useCost.kind/);
  });

  it("card text", () => {
    const L = (k) => ({ "BUXA.Config.CostKindShort.max": "of their total", "BUXA.Config.CostKindShort.half": "half" })[k] ?? k;
    expect(costText({ amount: 5 }, L)).toBe("5");
    expect(costText({ kind: "max", amount: 25 }, L)).toBe("25% of their total");
    expect(costText({ kind: "half" }, L)).toBe("half");
    expect(costText({ kind: "roll", roll: "1d6" }, L)).toBe("1d6");
    expect(paysSomething({ resource: "mp", kind: "half" })).toBe(true);
  });

  it("needs at least: blocks use below it, shows on the card, is checked", () => {
    const parts = costParts({ useCost: { resource: "mp", kind: "max", amount: 50, need: 20 } }, []);
    expect(parts[0].need).toBe(20);
    expect(unmetNeed(parts, () => ({ value: 19 }))).toEqual({ resource: "mp", amount: 20 });
    expect(unmetNeed(parts, () => ({ value: 20 }))).toBe(null);
    const L = (k) => ({ "BUXA.Config.CostKindShort.max": "of their total", "BUXA.Config.CostNeedShort": "needs {n}" })[k] ?? k;
    expect(costText({ kind: "max", amount: 50, need: 20 }, L)).toBe("50% of their total · needs 20");
    expect(errs({ useCost: { resource: "mp", amount: 1, need: -1 } })).toEqual(["useCost.need: 0 to 999999"]);
  });
});
