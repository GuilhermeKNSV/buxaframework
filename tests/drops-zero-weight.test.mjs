import { describe, it, expect } from "vitest";
import { rollEntry } from "../src/core/combat/drops.mjs";

describe("drop table weights of zero", () => {
  it("a quantity with weight 0 is never rolled, even when fractional weights leave a rounding remainder", () => {
    const entry = { id: "e", item: { name: "Gem" }, chance: 100, min: 1, max: 4, dest: "corpse", weights: { on: true, list: [0.1, 0.1, 0.6, 0] } };
    const rolls = [0, 1 - Number.EPSILON / 2];
    let i = 0;
    expect(rollEntry(entry, () => rolls[i++])).toBe(3);
  });
});
