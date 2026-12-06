import { describe, it, expect } from "vitest";
import { createRollDrag } from "../src/ui/chat/roll-drag.mjs";

function target() {
  const map = new Map();
  return {
    map,
    addEventListener: (t, fn) => { map.set(t, [...(map.get(t) ?? []), fn]); },
    removeEventListener: (t, fn) => { map.set(t, (map.get(t) ?? []).filter((f) => f !== fn)); },
    fire: (t, ev = {}) => { for (const fn of [...(map.get(t) ?? [])]) fn(ev); },
    count: () => [...map.values()].reduce((n, l) => n + l.length, 0)
  };
}

function setup() {
  const doc = target();
  const el = () => ({ classList: { add() {}, remove() {}, toggle() {} }, style: {}, remove() {}, hidden: false });
  Object.assign(doc, { createElement: el, body: { append() {} }, elementFromPoint: () => null, getElementById: () => null });
  const win = target();
  const env = Object.assign(win, { document: doc, game: { user: { isGM: true }, i18n: { localize: (k) => k, format: (k) => k } }, setTimeout: () => 0, clearTimeout() {}, innerWidth: 1000 });
  return { doc, win, drag: createRollDrag({ env }) };
}
const down = () => ({ preventDefault() {}, clientX: 0, clientY: 0 });

describe("roll drag without pointerup", () => {
  it("pointercancel removes every listener and a new drag can start", () => {
    const { doc, win, drag } = setup();
    drag.start(down(), 5, null);
    expect(doc.count()).toBeGreaterThan(0);
    doc.fire("pointercancel");
    expect(doc.count()).toBe(0);
    expect(win.count()).toBe(0);
    drag.start(down(), 5, null);
    expect(doc.count()).toBeGreaterThan(0);
  });

  it("window blur ends the drag the same way", () => {
    const { doc, win, drag } = setup();
    drag.start(down(), 5, null);
    win.fire("blur");
    expect(doc.count()).toBe(0);
    expect(win.count()).toBe(0);
  });
});
