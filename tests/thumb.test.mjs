import { describe, it, expect } from "vitest";
import { thumbOf, thumbStyle, panThumb, validateThumb } from "../src/core/items/thumb.mjs";
import { validateItemRules, defaultItemRules } from "../src/core/items/rules.mjs";

describe("small picture framing (board 90 A)", () => {
  it("no framing keeps the picture as it was; a framing becomes CSS variables", () => {
    expect(thumbStyle({})).toBe("");
    expect(thumbOf({})).toEqual({ zoom: 100, x: 50, y: 50, rot: 0, fit: "fill" });
    expect(thumbStyle({ thumb: { zoom: 180, x: 40, y: 22 } })).toBe("--tz:1.8;--tx:40%;--ty:22%;--tr:0deg;--tf:cover");
    expect(thumbStyle({ thumb: { zoom: 60, x: 50, y: 50, rot: -15, fit: "whole" } })).toBe("--tz:0.6;--tx:50%;--ty:50%;--tr:-15deg;--tf:contain");
  });
  it("dragging moves the picture the other way, less when zoomed, and stays inside", () => {
    expect(panThumb({ zoom: 100, x: 50, y: 50 }, 0.1, -0.2)).toEqual({ zoom: 100, x: 40, y: 70 });
    expect(panThumb({ zoom: 200, x: 50, y: 50 }, 0.1, 0)).toEqual({ zoom: 200, x: 45, y: 50 });
    expect(panThumb({ zoom: 100, x: 5, y: 95 }, 0.5, -0.5)).toEqual({ zoom: 100, x: 0, y: 100 });
  });
  it("checks the values", () => {
    const errs = [];
    validateThumb({ zoom: 10, x: 120, y: 10, rot: 270 }, (f, m) => errs.push(`${f}: ${m}`));
    expect(errs).toEqual(["thumb.zoom: 25 to 400 %", "thumb.x: 0 to 100 %", "thumb.rot: −180 to 180 degrees"]);
    expect(validateItemRules({ ...defaultItemRules(), thumb: { zoom: 150, x: 30, y: 60 } })).toEqual([]);
  });
});

import { applyLook, readLooks } from "../src/core/looks/looks.mjs";
describe("banner framing on a look (board 92)", () => {
  it("is saved on the look and cleared with null", () => {
    const flag = { schemaVersion: 1, worn: "a", cards: [{ id: "a", name: "A", art: "x.png" }] };
    const r = applyLook(flag, { type: "banner", id: "a", value: { zoom: 150, x: 40, y: 10 } });
    expect(r.ok).toBe(true);
    expect(readLooks(r.looks).cards[0].banner).toMatchObject({ zoom: 150, x: 40, y: 10 });
    expect(readLooks(applyLook(r.looks, { type: "banner", id: "a", value: null }).looks).cards[0].banner).toBeNull();
  });
});
