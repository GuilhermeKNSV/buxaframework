import { describe, it, expect } from "vitest";
import { readShowcase, withShowcase, shouldPlay } from "../src/core/combat/showcase.mjs";
import { readFit, applyLook, showcaseOf, readLooks, withActorShowcase, readActorShowcase, DEFAULT_FIT } from "../src/core/looks/looks.mjs";

describe("boss showcase (owner 2026-11-14)", () => {
  it("combatant flag: off by default; on plays once", () => {
    expect(readShowcase(undefined)).toEqual({ on: false, shown: false });
    expect(readShowcase({ schemaVersion: 9, on: true })).toEqual({ on: false, shown: false });
    const on = withShowcase(undefined, { on: true });
    expect(shouldPlay(on, false)).toBe(true);
    expect(shouldPlay(on, true)).toBe(false);
    expect(shouldPlay(withShowcase(on, { shown: true }), false)).toBe(false);
    expect(shouldPlay(withShowcase(on, { on: false }), false)).toBe(false);
  });

  it("placement is clamped; anything unreadable is the default", () => {
    expect(readFit(null)).toEqual(DEFAULT_FIT);
    expect(readFit({ x: 80, y: -80, scale: 999, rot: -90 })).toEqual({ x: 50, y: -50, scale: 250, rot: -45 });
    expect(readFit({ x: "3", scale: Number.NaN })).toEqual(DEFAULT_FIT);
  });

  it("a look stores its showcase picture, placement and subtitle", () => {
    let f = applyLook(undefined, { type: "add", id: "a1", name: "Main", token: "t.webp", art: "full.webp" }).looks;
    f = applyLook(f, { type: "set", id: "a1", field: "show", value: "cut.png" }).looks;
    f = applyLook(f, { type: "fit", id: "a1", value: { x: 10, y: -5, scale: 140, rot: 12 } }).looks;
    f = applyLook(f, { type: "set", id: "a1", field: "subtitle", value: "  The Ashen King  " }).looks;
    expect(readLooks(f).cards[0]).toMatchObject({ show: "cut.png", fit: { x: 10, y: -5, scale: 140, rot: 12 }, subtitle: "The Ashen King" });
    expect(applyLook(f, { type: "set", id: "a1", field: "show", value: "https://x/y.png" }).looks.cards[0].show).toBe("");
  });

  it("the character's showcase picture, else its full body", () => {
    expect(showcaseOf(undefined, "actor.webp")).toEqual({ img: "actor.webp", fit: DEFAULT_FIT, subtitle: "" });
    let f = withActorShowcase(undefined, { img: "cut.png" });
    f = withActorShowcase(f, { fit: { x: 5, y: 0, scale: 300, rot: 0 }, subtitle: "The Ashen King" });
    expect(showcaseOf(f, "actor.webp")).toEqual({ img: "cut.png", fit: { x: 5, y: 0, scale: 250, rot: 0 }, subtitle: "The Ashen King" });
    expect(readActorShowcase(withActorShowcase(f, { img: "../evil.png" })).img).toBe("");
    expect(readActorShowcase({ schemaVersion: 2, img: "x.png" }).img).toBe("");
  });
});
