// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { createMapButtons } from "../src/ui/scene/map-buttons.mjs";

function setup() {
  const hooks = {};
  const moves = [];
  const buttons = [{ id: "b1", name: "Door", x: 0, y: 0, w: 100, h: 100, locked: false, looks: "marker", shows: "always", use: "all" }];
  const env = {
    document,
    Hooks: { on: (n, fn) => { (hooks[n] ??= []).push(fn); } },
    game: { user: { isGM: true }, i18n: { localize: (k) => k } },
    canvas: { ready: true, scene: { id: "s1", grid: { size: 100, distance: 5 }, tokens: [] }, clientCoordinatesFromCanvas: (p) => p, canvasCoordinatesFromClient: (p) => p },
    ui: { controls: { control: { name: "tokens" } } }
  };
  const gm = { move: vi.fn((id, rect) => moves.push({ id, rect, scene: env.canvas.scene.id })), lock: vi.fn(), menu: vi.fn() };
  const map = createMapButtons({ env, registry: { get: () => ({}) }, list: () => buttons, act: {}, gm });
  map.mount();
  map.draw();
  const fire = (n) => { for (const fn of hooks[n] ?? []) fn(); };
  return { env, gm, moves, fire };
}

describe("map buttons: a scene change mid-drag", () => {
  it("drops the drag, so letting go on the next scene writes nothing there", () => {
    const { env, gm, fire } = setup();
    const el = document.querySelector("[data-btn-id=b1]");
    el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: 10, clientY: 10 }));
    document.dispatchEvent(new PointerEvent("pointermove", { clientX: 60, clientY: 60 }));
    // The GM's view moves to another scene while the button is held (a teleport, a pulled view).
    fire("canvasTearDown");
    env.canvas.scene = { id: "s2", grid: { size: 100, distance: 5 }, tokens: [] };
    fire("canvasReady");
    document.dispatchEvent(new PointerEvent("pointerup", { clientX: 60, clientY: 60 }));
    expect(gm.move).not.toHaveBeenCalled();
  });
});
