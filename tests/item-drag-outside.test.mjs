// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { makeItemDrag } from "../src/ui/base/item-drag.mjs";

/** Owner 2026-12-05: after a drop on the map failed, the player's drag never ended (ghost, range ring, lag). */
function setup(onDropOutside) {
  document.body.innerHTML = `<section id="root"><div data-bxf-grid data-cell="48" style="width:240px;height:240px"><div class="bxf-inv__item" data-item-id="i1" style="width:48px;height:48px"></div></div></section>`;
  const root = document.getElementById("root");
  const item = root.querySelector(".bxf-inv__item");
  item.getBoundingClientRect = () => ({ left: 0, top: 0, right: 48, bottom: 48, width: 48, height: 48, x: 0, y: 0 });
  const listen = (el, type, fn, opt) => el.addEventListener(type, fn, opt);
  const o = { scope: { listen }, modelOf: () => ({ id: "i1", w: 1, h: 1, x: 0, y: 0, rot: 0 }), verdict: () => ({ ok: false }), check: () => ({ ok: false }),
    onDrop: vi.fn(async () => false), onDropOutside, onOutside: vi.fn(), onOutsideEnd: vi.fn(), onEnd: vi.fn(), onOpen: () => {}, onMenu: () => {}, explain: () => "" };
  makeItemDrag(root, o);
  document.elementFromPoint = (x) => (x > 400 ? document.body : item);
  const ev = (type, x, y) => new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 });
  item.dispatchEvent(ev("pointerdown", 10, 10));
  document.dispatchEvent(ev("pointermove", 60, 60));
  document.dispatchEvent(ev("pointermove", 600, 300));
  return { o, ev };
}

describe("dropping outside the sheet", () => {
  it("a drop that throws still ends the drag: the ghost goes and the ring hides", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { o, ev } = setup(vi.fn(async () => { throw new Error("boom"); }));
    expect(document.querySelector(".bxf-inv-ghost")).not.toBeNull();
    document.dispatchEvent(ev("pointerup", 600, 300));
    await vi.waitFor(() => expect(document.querySelector(".bxf-inv-ghost")).toBeNull());
    expect(o.onOutsideEnd).toHaveBeenCalled();
    expect(o.onEnd).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("the ring hides as soon as the item is released, before the drop answers", async () => {
    let answer;
    const { o, ev } = setup(vi.fn(() => new Promise((r) => { answer = r; })));
    document.dispatchEvent(ev("pointerup", 600, 300));
    await Promise.resolve();
    expect(o.onOutsideEnd).toHaveBeenCalled();
    answer(true);
    await vi.waitFor(() => expect(document.querySelector(".bxf-inv-ghost")).toBeNull());
  });
});
