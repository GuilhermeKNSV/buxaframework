import { describe, it, expect } from "vitest";
import { parseAmount, parseBonus, planChange, previewOf, quickSteps } from "../src/core/hud/amounts.mjs";

describe("NPC action roll bonus", () => {
  it("strips whitespace (not the letter s) and reads minus signs", () => {
    expect(parseBonus("+ 2")).toBe(2);
    expect(parseBonus("- 3")).toBe(-3);
    expect(parseBonus("−4")).toBe(-4);
    expect(Number.isNaN(parseBonus("2s"))).toBe(true);
  });
});

describe("token card amounts (board 72 A)", () => {
  it("reads what is typed: take, give, set, a bare number, dice", () => {
    expect(parseAmount("−12")).toEqual({ ok: true, kind: "delta", sign: -1, number: 12 });
    expect(parseAmount("+5")).toEqual({ ok: true, kind: "delta", sign: 1, number: 5 });
    expect(parseAmount("=30")).toEqual({ ok: true, kind: "set", sign: 1, number: 30 });
    expect(parseAmount("12")).toMatchObject({ kind: "delta", sign: -1 });
    expect(parseAmount("12", "set")).toMatchObject({ kind: "set", number: 12 });
    expect(parseAmount("-2d6+1")).toEqual({ ok: true, kind: "delta", sign: -1, dice: "2d6+1" });
    for (const bad of ["", "abc", "1d", "--3", "=", "5e3"]) expect(parseAmount(bad).ok).toBe(false);
  });

  it("Damage on HP goes through dnd5e; other resources and Set write the number, kept within 0..max", () => {
    const hp = { value: 34, max: 52, hp: true };
    const mana = { value: 18, max: 30 };
    expect(planChange(hp, parseAmount("-12"), 12)).toEqual({ via: "damage", amount: 12 });
    expect(planChange(hp, parseAmount("+5"), 5)).toEqual({ via: "damage", amount: -5 });
    expect(planChange(hp, parseAmount("-12"), 12, "set")).toEqual({ via: "set", value: 22 });
    expect(planChange(mana, parseAmount("-40"), 40)).toEqual({ via: "set", value: 0 });
    expect(planChange(mana, parseAmount("=99"), 99)).toEqual({ via: "set", value: 30 });
    expect(planChange(mana, parseAmount("=18"), 18)).toEqual({ via: "none" });
  });

  it("the bar's preview while typing; quick buttons from the setting", () => {
    expect(previewOf({ value: 34, max: 52 }, parseAmount("-12"))).toBe(22);
    expect(previewOf({ value: 34, max: 52 }, parseAmount("2d6"))).toBeNull();
    expect(quickSteps(null)).toEqual([10, 5, 1]);
    expect(quickSteps([1, 25, 5, 5, 0, "x"])).toEqual([25, 5, 1]);
  });
});
