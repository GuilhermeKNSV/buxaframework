import { describe, it, expect } from "vitest";
import { rollText } from "../src/core/items/roll-plan.mjs";

describe("rollText keeps advantage / disadvantage for every kind of roll", () => {
  const range = { known: true, roll: "1d21+17" };
  const fixed = { known: true, roll: "16" };
  const dice = { known: true, count: 1, faces: 20, flat: 3, parts: [] };
  it("Range and Fixed rolls", () => {
    expect(rollText({ name: "Cut", rollMode: "advantage" }, range)).toBe("{1d21+17,1d21+17}kh");
    expect(rollText({ name: "Cut", rollMode: "disadvantage" }, fixed)).toBe("{16,16}kl");
    expect(rollText({ name: "Cut" }, range)).toBe("1d21[Cut]+17");
  });
  it("dice rolls wrap once", () => {
    expect(rollText({ name: "Cut", rollMode: "advantage" }, dice)).toBe("{1d20+3,1d20+3}kh");
    expect(rollText({ name: "Cut", rollMode: "disadvantage" }, dice)).toBe("{1d20+3,1d20+3}kl");
    expect(rollText({ name: "Cut" }, dice)).toBe("1d20[Cut]+3");
  });
});
