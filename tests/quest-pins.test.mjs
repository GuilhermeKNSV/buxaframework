import { describe, it, expect } from "vitest";
import { readPins, togglePin, placePin, moveDock, collapseDock, prunePins, clampTo, PIN_LIMIT } from "../src/core/items/quest-pins.mjs";

const t = (n) => ({ item: `Actor.a.Item.${n}`, evo: "div", quest: `q${n}` });

describe("pinned quests (board 70 C)", () => {
  it("reads safely: unknown versions, bad entries and duplicates are dropped", () => {
    expect(readPins({ schemaVersion: 2, pins: [t(1)] }).pins).toEqual([]);
    const r = readPins({ schemaVersion: 1, pins: [t(1), t(1), { item: 3 }, { ...t(2), x: 10.4, y: 20 }], dock: { x: 5, y: "a", collapsed: true } });
    expect(r.pins).toEqual([t(1), { ...t(2), x: 10, y: 20 }]);
    expect(r.dock).toEqual({ x: 5, y: null, collapsed: true });
  });

  it("pin, unpin, a limit; pulled out and put back; the dock moves and collapses", () => {
    let s = readPins(null);
    s = togglePin(s, t(1)).state;
    expect(s.pins).toEqual([t(1)]);
    s = placePin(s, t(1), 300, 120);
    expect(s.pins[0]).toMatchObject({ x: 300, y: 120 });
    s = placePin(s, t(1), null, null);
    expect(s.pins[0]).toEqual(t(1));
    expect(togglePin(s, t(1)).state.pins).toEqual([]);
    for (let i = 2; i <= PIN_LIMIT; i += 1) s = togglePin(s, t(i)).state;
    expect(togglePin(s, t(99))).toEqual({ ok: false, reason: "full" });
    expect(moveDock(s, 40, 50).dock).toMatchObject({ x: 40, y: 50 });
    expect(collapseDock(s, true).dock.collapsed).toBe(true);
    expect(prunePins(s, (p) => p.quest !== "q1").pins.some((p) => p.quest === "q1")).toBe(false);
  });

  it("cards stay on screen", () => {
    expect(clampTo(-50, 2000, 270, 100, 1600, 900)).toEqual({ x: 8, y: 792 });
  });
});
