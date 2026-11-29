import { describe, it, expect } from "vitest";
import { thumbOf, thumbStyle, panThumb, validateThumb } from "../src/core/items/thumb.mjs";
import { validateItemRules, defaultItemRules } from "../src/core/items/rules.mjs";

describe("small picture framing (board 90 A)", () => {
  it("no framing keeps the picture as it was; a framing becomes CSS variables", () => {
    expect(thumbStyle({})).toBe("");
    expect(thumbOf({})).toEqual({ zoom: 100, x: 50, y: 50 });
    expect(thumbStyle({ thumb: { zoom: 180, x: 40, y: 22 } })).toBe("--tz:1.8;--tx:40%;--ty:22%");
  });
  it("dragging moves the picture the other way, less when zoomed, and stays inside", () => {
    expect(panThumb({ zoom: 100, x: 50, y: 50 }, 0.1, -0.2)).toEqual({ zoom: 100, x: 40, y: 70 });
    expect(panThumb({ zoom: 200, x: 50, y: 50 }, 0.1, 0)).toEqual({ zoom: 200, x: 45, y: 50 });
    expect(panThumb({ zoom: 100, x: 5, y: 95 }, 0.5, -0.5)).toEqual({ zoom: 100, x: 0, y: 100 });
  });
  it("checks the values", () => {
    const errs = [];
    validateThumb({ zoom: 50, x: 120, y: 10 }, (f, m) => errs.push(`${f}: ${m}`));
    expect(errs).toEqual(["thumb.zoom: 100 to 400 %", "thumb.x: 0 to 100 %"]);
    expect(validateItemRules({ ...defaultItemRules(), thumb: { zoom: 150, x: 30, y: 60 } })).toEqual([]);
  });
});
