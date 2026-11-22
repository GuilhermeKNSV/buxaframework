import { describe, it, expect } from "vitest";
import { buildTokenCard } from "../src/ui/hud/token-menu-context.mjs";

const L = (k) => k.split(".").pop();
const F = (k, d) => `${L(k)}${JSON.stringify(d)}`;
const hero = (hp, mana = 18) => ({ name: "Aria", sub: "Level 5", color: "x", resources: [
  { id: "hp", label: "Health", color: "red", value: hp, max: 52, temp: 5, hp: true },
  { id: "mana", label: "Mana", color: "blue", value: mana, max: 30 }
] });

describe("the token card (board 72 A)", () => {
  it("the first resource is open; a typed take shows the part that would go, striped", () => {
    const v = buildTokenCard([hero(34)], { L, F, mode: "damage", typed: "-12" });
    expect(v.bars.map((b) => b.open)).toEqual([true, false]);
    expect(v.bars[0]).toMatchObject({ value: "34", temp: expect.stringContaining("5"), prev: { left: 42, width: 23 } });
    expect(v.down.map((d) => d.label)).toEqual(["−10", "−5", "−1"]);
    expect(v.up.map((d) => d.label)).toEqual(["+1", "+5", "+10"]);
  });

  it("a gain shows green; something unreadable is marked; Set mode reads a bare number as the new value", () => {
    expect(buildTokenCard([hero(34)], { L, F, mode: "damage", typed: "+8" }).bars[0].gain).toMatchObject({ left: 65 });
    expect(buildTokenCard([hero(34)], { L, F, mode: "damage", typed: "abc" }).bars[0].bad).toBe(true);
    expect(buildTokenCard([hero(34)], { L, F, mode: "set", typed: "52" }).bars[0].gain).toBeTruthy();
  });

  it("several tokens: one card, values as a range, only resources they all have", () => {
    const bear = { name: "Bear", sub: "NPC", color: "x", resources: [{ id: "hp", label: "Health", color: "red", value: 12, max: 34, hp: true }] };
    const v = buildTokenCard([bear, { ...bear, resources: [{ ...bear.resources[0], value: 34 }] }, hero(20)], { L, F, mode: "damage", open: "mana" });
    expect(v.bars.map((b) => b.id)).toEqual(["hp"]);
    expect(v.bars[0]).toMatchObject({ value: "12–34", open: true, temp: "" });
    expect(v.name).toContain("3");
  });

  it("no resources: says so; no mode switch", () => {
    const v = buildTokenCard([{ name: "Door", sub: "", color: "x", resources: [] }], { L, F, mode: "damage" });
    expect(v).toMatchObject({ empty: true, bars: [] });
  });
});
