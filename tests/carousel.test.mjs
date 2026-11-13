import { describe, it, expect } from "vitest";
import { buildCarouselView } from "../src/ui/combat/carousel-context.mjs";

const F = (k, d) => `${k}:${Object.values(d).join(",")}`;
const S = { beforeStart: true, enemies: "bars", effects: true, defeated: "fade" };
const t = (o) => ({ id: "a", name: "Aria", img: "a.webp", initiative: 21, enemy: false, mine: false, hidden: false, defeated: false, gone: false, current: false,
  bars: [{ id: "hp", label: "HP", value: 41, max: 64, color: "g" }], effects: [], ...o });
const run = (turns, o = {}) => buildCarouselView({ isGM: false, combat: { started: true, round: 3 }, turns, settings: { ...S, ...o.settings }, ...o }, { format: F });

describe("combat carousel view (board 38 A)", () => {
  it("hidden until combat starts by default; shown while preparing when asked", () => {
    expect(run([t()], { combat: { started: false, round: 0 } }).show).toBe(false);
    expect(run([t()], { combat: { started: false, round: 0 }, settings: { beforeStart: false } }).show).toBe(true);
    expect(run([], {}).show).toBe(false);
  });
  it("the acting one is on, earlier ones are done, the plate says whose turn", () => {
    const v = run([t({ id: "a" }), t({ id: "b", name: "Borin", current: true, mine: true }), t({ id: "c" })]);
    expect(v.cards.map((c) => [c.id, c.on, c.done])).toEqual([["a", false, true], ["b", true, false], ["c", false, false]]);
    expect(v.plate).toBe("BUXA.Carousel.YourTurn:Borin");
    // Owner 2026-11-13: the card already shows the name; by default only "Your turn" gets the line.
    expect(run([t({ current: true })], { isGM: true }).plate).toBeNull();
    expect(run([t({ current: true })], { isGM: true, settings: { plate: "always" } }).plate).toBe("Aria");
    expect(run([t({ current: true, mine: true })], { settings: { plate: "never" } }).plate).toBeNull();
  });
  it("players see enemies' bars without numbers and never their initiative", () => {
    const enemy = t({ id: "e", enemy: true, initiative: 17 });
    const v = run([enemy]);
    expect(v.cards[0]).toMatchObject({ ini: null, bars: [{ pct: 64, text: null }] });
    expect(run([enemy], { settings: { enemies: "none" } }).cards[0].bars).toEqual([]);
    expect(run([enemy], { settings: { enemies: "exact" } }).cards[0].bars[0].text).toBe("41/64");
    expect(run([enemy], { isGM: true }).cards[0]).toMatchObject({ ini: "17", bars: [{ text: "41/64" }] });
  });
  it("hidden combatants: never for players, faded for the GM", () => {
    expect(run([t({ hidden: true })]).show).toBe(false);
    expect(run([t({ hidden: true })], { isGM: true }).cards[0].faded).toBe(true);
  });
  it("defeated: grey, then gone after their round, unless set to stay", () => {
    expect(run([t({ defeated: true })]).cards[0].dead).toBe(true);
    expect(run([t({ defeated: true, gone: true })]).show).toBe(false);
    expect(run([t({ defeated: true, gone: true })], { settings: { defeated: "stay" } }).cards).toHaveLength(1);
  });
  it("effects: up to four with turns left, the rest counted; off hides them", () => {
    const effects = Array.from({ length: 6 }, (_, i) => ({ name: `E${i}`, img: "", color: "c", left: i === 0 ? null : i }));
    const c = run([t({ effects })]).cards[0];
    expect(c.effects.map((e) => e.left)).toEqual(["∞", 1, 2, 3]);
    expect(c.more).toBe(2);
    expect(run([t({ effects })], { settings: { effects: false } }).cards[0].effects).toEqual([]);
  });
  it("empty bars (no maximum) are left out", () => {
    expect(run([t({ bars: [{ id: "x", label: "X", value: 0, max: 0, color: "c" }] })]).cards[0].bars).toEqual([]);
  });
});
