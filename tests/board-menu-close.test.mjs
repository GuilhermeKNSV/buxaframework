import { describe, it, expect, vi } from "vitest";
import { outsideCloser } from "../src/ui/journal/board-view.mjs";

function fakeDoc() {
  const ls = new Set();
  return { addEventListener: (_t, f) => ls.add(f), removeEventListener: (_t, f) => ls.delete(f), press: (target) => [...ls].forEach((f) => f({ target })), count: () => ls.size };
}

describe("board context menu: closes on a press outside", () => {
  it("a press inside the menu first does not use up the outside close", () => {
    const doc = fakeDoc();
    const inside = {};
    const m = { contains: (t) => t === inside, remove: vi.fn() };
    outsideCloser(doc, m, (f) => f());
    doc.press(inside);
    expect(m.remove).not.toHaveBeenCalled();
    doc.press({});
    expect(m.remove).toHaveBeenCalled();
    expect(doc.count()).toBe(0);
  });
  it("closing from the menu unhooks the listener, even before it was hooked", () => {
    const doc = fakeDoc();
    const m = { contains: () => false, remove: vi.fn() };
    let later;
    const close = outsideCloser(doc, m, (f) => { later = f; });
    close();
    later();
    expect(doc.count()).toBe(0);
  });
});
