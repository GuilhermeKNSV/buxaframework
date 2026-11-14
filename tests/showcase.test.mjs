import { describe, it, expect } from "vitest";
import { readShowcase, withShowcase, shouldPlay, shouldPlayAgain } from "../src/core/combat/showcase.mjs";
import { readFit, applyLook, showcaseOf, readLooks, withActorShowcase, readActorShowcase, DEFAULT_FIT } from "../src/core/looks/looks.mjs";

describe("boss showcase (owner 2026-11-14)", () => {
  it("combatant flag: off by default; on plays once", () => {
    expect(readShowcase(undefined)).toEqual({ on: false, shown: false, again: false, look: null, only: null });
    expect(readShowcase({ schemaVersion: 9, on: true })).toEqual({ on: false, shown: false, again: false, look: null, only: null });
    const on = withShowcase(undefined, { on: true });
    expect(shouldPlay(on, false)).toBe(true);
    expect(shouldPlay(on, true)).toBe(false);
    expect(shouldPlay(withShowcase(on, { shown: true }), false)).toBe(false);
    expect(shouldPlay(withShowcase(on, { on: false }), false)).toBe(false);
  });

  it("show again on a new look: only once shown, only with the option, only for a different look", () => {
    const shown = withShowcase(undefined, { on: true, shown: true, look: "a" });
    expect(shouldPlayAgain(shown, "b", false)).toBe(false);
    const again = withShowcase(shown, { again: true });
    expect(shouldPlayAgain(again, "a", false)).toBe(false);
    expect(shouldPlayAgain(again, "b", false)).toBe(true);
    expect(shouldPlayAgain(again, "b", true)).toBe(false);
    expect(shouldPlayAgain(again, null, false)).toBe(false);
    expect(shouldPlayAgain(withShowcase(again, { look: "b" }), "b", false)).toBe(false);
    expect(shouldPlayAgain(withShowcase(again, { on: false }), "b", false)).toBe(false);
  });

  it("only on a chosen look: never on the first turn; once, when that look is put on", () => {
    const only = withShowcase(undefined, { on: true, only: "dragon" });
    expect(shouldPlay(only, false)).toBe(false);
    expect(shouldPlayAgain(only, "human", false)).toBe(false);
    expect(shouldPlayAgain(only, "dragon", false)).toBe(true);
    expect(shouldPlayAgain(withShowcase(only, { look: "dragon", shown: true }), "dragon", false)).toBe(false);
    expect(shouldPlayAgain(withShowcase(only, { on: false }), "dragon", false)).toBe(false);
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
    expect(showcaseOf(undefined, "actor.webp")).toMatchObject({ img: "actor.webp", fit: DEFAULT_FIT, subtitle: "", music: null, duck: "quiet", after: "back" });
    let f = withActorShowcase(undefined, { img: "cut.png" });
    f = withActorShowcase(f, { fit: { x: 5, y: 0, scale: 300, rot: 0 }, subtitle: "The Ashen King" });
    expect(showcaseOf(f, "actor.webp")).toMatchObject({ img: "cut.png", fit: { x: 5, y: 0, scale: 250, rot: 0 }, subtitle: "The Ashen King" });
    expect(readActorShowcase(withActorShowcase(f, { img: "../evil.png" })).img).toBe("");
    expect(readActorShowcase({ schemaVersion: 2, img: "x.png" }).img).toBe("");
  });
});

import { readShowcaseMusic } from "../src/core/looks/looks.mjs";
describe("showcase music (board 58 A)", () => {
  it("keeps a file or YouTube part, its choices, and drops broken music", () => {
    let f = withActorShowcase(undefined, { music: { source: "file", path: "music/iron.mp3", name: "Iron Siege", start: 42, end: 78.5, fadeIn: 2, fadeOut: 3, volume: 0.7 }, duck: "stop", after: "keep" });
    expect(showcaseOf(f)).toMatchObject({ music: { source: "file", path: "music/iron.mp3", start: 42, end: 78.5, volume: 0.7 }, duck: "stop", after: "keep" });
    f = withActorShowcase(f, { music: null });
    expect(showcaseOf(f).music).toBeNull();
    expect(readShowcaseMusic({ source: "file", path: "https://assets.forge-vtt.com/x/boss.mp3" })?.path).toBe("https://assets.forge-vtt.com/x/boss.mp3");
    expect(readShowcaseMusic({ source: "file", path: "javascript:alert(1)" })).toBeNull();
    expect(readShowcaseMusic({ source: "file", path: "" })).toBeNull();
    expect(readShowcaseMusic({ source: "youtube", videoId: "dQw4w9WgXcQ" })).toMatchObject({ videoId: "dQw4w9WgXcQ", path: null });
    expect(readShowcaseMusic({ source: "youtube", videoId: "nope" })).toBeNull();
    expect(withActorShowcase(undefined, { duck: "loud" }).duck).toBe("quiet");
  });
});
