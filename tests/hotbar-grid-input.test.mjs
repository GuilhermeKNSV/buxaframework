import { describe, it, expect } from "vitest";
import { defaultHotbar, gridInput, applyAction } from "../src/core/hotbar/hotbar.mjs";

describe("hotbar size input: a blank field keeps the current size", () => {
  const h = { ...defaultHotbar(), rows: 2, cols: 8 };

  it("blank or missing fields keep the current rows and columns, never 0", () => {
    expect(gridInput(h, { rows: "", cols: "" })).toEqual({ rows: 2, cols: 8 });
    expect(gridInput(h, { rows: "  ", cols: "12" })).toEqual({ rows: 2, cols: 12 });
    expect(gridInput(h, {})).toEqual({ rows: 2, cols: 8 });
  });

  it("typed numbers go through as numbers; out-of-range values are still refused by the action", () => {
    expect(gridInput(h, { rows: "3", cols: "10" })).toEqual({ rows: 3, cols: 10 });
    const bad = gridInput(h, { rows: "0", cols: "10" });
    expect(applyAction(h, { type: "grid", ...bad }).ok).toBe(false);
  });
});
