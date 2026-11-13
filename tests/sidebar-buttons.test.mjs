// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { effectiveLayout, readLayout, moveTab, stepTab, orderTabs, layoutOf } from "../src/core/sidebar/layout.mjs";
import { createSidebarButtons } from "../src/ui/sidebar/sidebar-buttons.mjs";

const TABS = ["chat", "combat", "scenes", "actors", "items"];
const L = (order, hidden = []) => layoutOf(order, hidden);

describe("sidebar layout: core (M11b, R24, R25, R42)", () => {
  it("personal order wins; unknown tabs keep their native place", () => {
    expect(effectiveLayout(TABS, L(["items", "chat"]), null, true).order).toEqual(["items", "chat", "combat", "scenes", "actors"]);
    expect(effectiveLayout(TABS, L(["items"]), L(["actors"]), true).order[0]).toBe("actors");
    expect(orderTabs(["a", "b"], ["zzz", "b"])).toEqual(["b", "a"]);
  });
  it("buttons the GM hides for everyone stay hidden for players, not for the GM (R25)", () => {
    const world = L([], ["scenes"]);
    const player = effectiveLayout(TABS, world, L(["chat"], []), false);
    expect([...player.hidden]).toEqual(["scenes"]);
    expect([...player.locked]).toEqual(["scenes"]);
    expect([...effectiveLayout(TABS, world, L(["chat"], []), true).hidden]).toEqual([]);
  });
  it("moves by drag and by arrow keys, and never misreads stored data", () => {
    expect(moveTab(TABS, "items", 0)).toEqual(["items", "chat", "combat", "scenes", "actors"]);
    expect(stepTab(TABS, "chat", -1)).toEqual(TABS);
    expect(stepTab(TABS, "chat", 1)[1]).toBe("chat");
    expect(readLayout({ schemaVersion: 2, order: ["x"] }).order).toEqual([]);
    expect(readLayout({ schemaVersion: 1, order: ["a", "a", 3, "../x"], hidden: "nope" })).toEqual({ schemaVersion: 1, order: ["a"], hidden: [] });
  });
});

function setup({ isGM = true } = {}) {
  document.body.innerHTML = `<nav id="sidebar-tabs"><menu>${TABS.map((t) => `<li><button type="button" data-action="tab" data-tab="${t}"></button></li>`).join("")}<li><button type="button" class="collapse"></button></li></menu></nav>`;
  const store = { sidebarLayout: L([]), sidebarLayoutWorld: L([]) };
  const registry = { get: (k) => store[k], set: vi.fn(async (k, v) => { store[k] = v; }) };
  const env = { document, innerWidth: 1200, game: { user: { isGM }, i18n: { localize: (k) => k } }, Hooks: { on: () => {} } };
  const sb = createSidebarButtons({ env, registry });
  sb.start();
  return { sb, store, registry };
}
const li = (t) => document.querySelector(`[data-tab="${t}"]`).closest("li");

describe("sidebar buttons: edit mode (M11b, board 41 A)", () => {
  it("applies order with CSS only, adds ✎, and blocks tab switching while editing (R27)", () => {
    const w = setup();
    w.store.sidebarLayout = L(["items", "chat"], ["scenes"]);
    w.sb.apply();
    expect(li("items").style.order).toBe("0");
    expect(li("scenes").classList.contains("bxf-sb-hidden")).toBe(true);
    expect(document.querySelector(".bxf-sb-pen")).not.toBeNull();
    w.sb.open();
    expect(li("scenes").classList.contains("bxf-sb-off")).toBe(true);
    const seen = vi.fn();
    document.getElementById("sidebar-tabs").addEventListener("click", seen);
    document.querySelector('[data-tab="chat"]').click();
    expect(seen).not.toHaveBeenCalled();
    w.sb.close();
  });
  it("eye toggles, arrow keys move, Save for me stores only my layout", async () => {
    const w = setup();
    w.sb.open();
    document.querySelector('[data-sb-eye="combat"]').click();
    const b = document.querySelector('[data-tab="items"]');
    b.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
    document.querySelector('[data-sb="me"]').click();
    await Promise.resolve();
    expect(w.store.sidebarLayout.order).toEqual(["chat", "combat", "scenes", "items", "actors"]);
    expect(w.store.sidebarLayout.hidden).toEqual(["combat"]);
    expect(w.sb.editing()).toBe(false);
  });
  it("players cannot show a button the GM hid for everyone, and have no Save for everyone", () => {
    const w = setup({ isGM: false });
    w.store.sidebarLayoutWorld = L([], ["scenes"]);
    w.sb.open();
    expect(document.querySelector('[data-sb="all"]')).toBeNull();
    document.querySelector('[data-sb-eye="scenes"]').click();
    expect(li("scenes").classList.contains("bxf-sb-off")).toBe(true);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(w.sb.editing()).toBe(false);
  });
});
