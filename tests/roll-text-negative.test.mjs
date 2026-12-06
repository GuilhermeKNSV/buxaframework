import { describe, it, expect } from "vitest";
import { rollText } from "../src/core/items/roll-plan.mjs";

describe("rollText labels a negative Fixed roll", () => {
  it("keeps the label on a leading minus", () => {
    expect(rollText({ name: "Cut" }, { known: true, roll: "-3" })).toBe("-3[Cut]");
    expect(rollText({ name: "Cut" }, { known: true, roll: "16" })).toBe("16[Cut]");
    expect(rollText({ name: "Cut" }, { known: true, roll: "1d4-3" })).toBe("1d4[Cut]-3");
  });
});
