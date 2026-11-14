import { describe, it, expect } from "vitest";
import { hpChip, effectChip, chipOffset } from "../src/core/combat/token-numbers.mjs";

describe("numbers over tokens (board 53 A)", () => {
  it("damage, healing and temp HP, with a minus sign that reads well", () => {
    expect(hpChip({ hp: -7, temp: 0, total: -7 }, 60)).toEqual({ kind: "damage", text: "−7", big: false });
    expect(hpChip({ hp: 12, temp: 0, total: 12 }, 60)).toEqual({ kind: "healing", text: "+12", big: false });
    expect(hpChip({ hp: 0, temp: 5, total: 5 }, 60)).toEqual({ kind: "temp", text: "+5", big: false });
    expect(hpChip({ hp: -3, temp: -5, total: -8 }, 60).text).toBe("−8");
  });
  it("big when a quarter of max HP or more; nothing for no change", () => {
    expect(hpChip({ hp: -15, total: -15 }, 60).big).toBe(true);
    expect(hpChip({ hp: -14, total: -14 }, 60).big).toBe(false);
    expect(hpChip({ hp: -5, total: -5 }, 0).big).toBe(false);
    expect(hpChip({ hp: 0, temp: 0, total: 0 }, 60)).toBeNull();
    expect(hpChip(null, 60)).toBeNull();
  });
  it("effects, and chips side by side", () => {
    expect(effectChip(" Poisoned ", true).text).toBe("+ Poisoned");
    expect(effectChip("Poisoned", false).text).toBe("− Poisoned");
    expect([0, 1, 2, 3].map((i) => chipOffset(i, 30, 10))).toEqual([{ x: 0, y: 0 }, { x: 10, y: -30 }, { x: -10, y: -60 }, { x: 10, y: -90 }]);
  });
});
