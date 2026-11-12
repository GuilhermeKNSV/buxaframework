import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { defaultEffect } from "../src/core/effects/template.mjs";
import { makeInstance } from "../src/core/effects/instances.mjs";
import { CARDS, seenAs, timeState, placeCards } from "../src/core/effects/display.mjs";

const inst = (over = {}, o = { via: "use" }) => makeInstance({ uuid: "Item.a", name: "X", img: "", rarity: "epic", effect: { ...defaultEffect(), ...over } }, o);

describe("M5-7 effect display rules", () => {
  it("discovery: the GM sees everything; players see what the state allows", () => {
    expect(["revealed", "locked", "hidden", "gmOnly"].map((d) => seenAs(d, true))).toEqual(["full", "full", "full", "full"]);
    expect(["revealed", "locked", "hidden", "gmOnly"].map((d) => seenAs(d, false))).toEqual(["full", "locked", "hidden", "none"]);
    // An unknown state is never shown to players.
    expect(seenAs("???", false)).toBe("none");
  });
  it("time left: turns with a bar, last turn, worn item, passive, permanent", () => {
    expect(timeState(inst({ turns: 4 }))).toEqual({ kind: "turns", n: 4, fraction: 1 });
    expect(timeState({ ...inst({ turns: 4 }), remaining: 2 })).toEqual({ kind: "turns", n: 2, fraction: 0.5 });
    expect(timeState({ ...inst({ turns: 4 }), remaining: 1 })).toMatchObject({ kind: "last", n: 1 });
    expect(timeState(inst({ mode: "passive" }))).toEqual({ kind: "passive" });
    expect(timeState(inst({ mode: "permanent" }))).toEqual({ kind: "permanent" });
    expect(timeState(inst({ mode: "passive" }, { via: "equipped", sourceItemId: "i", attachment: "a" }))).toEqual({ kind: "equipped" });
  });

  const sheet = { left: 400, top: 100, width: 620, height: 700 };
  const place = (o) => placeCards({ sheet, viewport: { width: 1600 }, header: 120, count: 3, ...o });
  it("cards go right when there is room, left otherwise, compact when narrow, nowhere when there is none", () => {
    expect(place()).toMatchObject({ show: true, side: "right", compact: false, columns: 1, left: 1020 + CARDS.gap, top: 220, height: 580 });
    // No room on the right, room on the left.
    expect(place({ viewport: { width: 1100 } })).toMatchObject({ side: "left", compact: false, left: 400 - CARDS.gap - CARDS.full });
    // Neither side fits a full card: compact on the roomier side.
    expect(place({ sheet: { ...sheet, left: 100 }, viewport: { width: 900 } })).toMatchObject({ side: "right", compact: true, width: CARDS.compact });
    expect(place({ sheet: { ...sheet, left: 20 }, viewport: { width: 660 } })).toEqual({ show: false });
    expect(place({ count: 0 })).toEqual({ show: false });
  });
  it("the user's pins win; a pinned side with no room shows nothing", () => {
    expect(place({ side: "left" })).toMatchObject({ side: "left", compact: false });
    expect(place({ size: "compact" })).toMatchObject({ side: "right", compact: true });
    expect(place({ side: "left", sheet: { ...sheet, left: 30 } })).toEqual({ show: false });
    // Pinned "full" with too little room falls back to compact rather than hiding the effects.
    expect(place({ size: "full", sheet: { ...sheet, left: 100 }, viewport: { width: 900 } })).toMatchObject({ compact: true });
  });
  it("too many for the sheet's height: compact, then a second column, then scrolling", () => {
    expect(place({ count: 9 })).toMatchObject({ compact: false, rows: 9, scroll: false });
    expect(place({ count: 10 })).toMatchObject({ compact: true, rows: 9, columns: 2, scroll: false });
    expect(place({ count: 19 })).toMatchObject({ compact: true, columns: 3 });
    expect(place({ count: 40, sheet: { ...sheet, height: 300 } })).toMatchObject({ compact: true, scroll: true });
    // A sheet too short for a single card shows none.
    expect(place({ sheet: { ...sheet, height: 150 } })).toEqual({ show: false });
  });
  it("property: shown cards never overlap the sheet and never leave the screen sideways", () => {
    fc.assert(fc.property(
      fc.integer({ min: 0, max: 1800 }), fc.integer({ min: 300, max: 1200 }), fc.integer({ min: 200, max: 1100 }),
      fc.integer({ min: 600, max: 2600 }), fc.integer({ min: 1, max: 40 }),
      fc.constantFrom("auto", "left", "right"), fc.constantFrom("auto", "full", "compact"),
      (left, width, height, vw, count, side, size) => {
        fc.pre(left + width <= vw);
        const s = { left, top: 0, width, height };
        const p = placeCards({ sheet: s, viewport: { width: vw }, header: 120, count, side, size });
        if (!p.show) return;
        expect(p.left).toBeGreaterThanOrEqual(0);
        expect(p.left + p.width).toBeLessThanOrEqual(vw);
        if (p.side === "right") expect(p.left).toBeGreaterThanOrEqual(left + width);
        else expect(p.left + p.width).toBeLessThanOrEqual(left);
        expect(p.rows).toBeGreaterThanOrEqual(1);
        if (!p.scroll) expect(p.columns * p.rows).toBeGreaterThanOrEqual(count);
      }));
  });
});
