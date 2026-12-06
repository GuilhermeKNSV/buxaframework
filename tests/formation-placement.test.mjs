// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { createFormationPlacement } from "../src/integrations/formation-placement.mjs";

function setup() {
  const board = document.createElement("div");
  board.id = "board";
  document.body.append(board);
  const member = (id, dx) => ({ id, tokenId: null, img: "", actor: { type: "npc" }, flags: { buxaframework: { formation: { dx, dy: 0 } } } });
  const combat = { name: "Goblins", scene: null, turns: [member("a", 0), member("b", 1), member("c", 2)] };
  const scene = { id: "s", grid: { size: 100 }, tokens: [], dimensions: { sceneRect: { x: 0, y: 0, width: 1000, height: 1000 } } };
  const hooks = new Map();
  const env = {
    document,
    game: { i18n: { localize: (k) => k, format: (k) => k } },
    canvas: { scene, canvasCoordinatesFromClient: (p) => p, clientCoordinatesFromCanvas: (p) => p },
    Hooks: { on: (h, fn) => hooks.set(h, fn), off: (h) => hooks.delete(h) }
  };
  const placedIds = [];
  let release;
  const encounter = {
    place: async (_combat, c) => {
      placedIds.push(c.id);
      if (c.id === "a") await new Promise((r) => { release = r; });
      return { ok: true, rect: { x: 0, y: 0, w: 100, h: 100 } };
    }
  };
  const warns = [];
  const fp = createFormationPlacement({ env, encounter, notify: { warn: (m) => warns.push(m) } });
  return { fp, combat, board, hooks, placedIds, warns, releaseFirst: () => release() };
}

describe("formation placement", () => {
  it("Escape while the group is being placed stops there: the rest are not placed and a new placement is not cancelled", async () => {
    const w = setup();
    const first = w.fp.place(w.combat);
    w.board.dispatchEvent(Object.assign(new Event("pointerdown", { bubbles: true }), { button: 0, clientX: 150, clientY: 150 }));
    await Promise.resolve();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(await first).toEqual({ ok: true, placed: 0 });
    // A new placement starts before the first token write finishes.
    const second = w.fp.place(w.combat);
    w.releaseFirst();
    await new Promise((r) => setTimeout(r, 0));
    expect(w.placedIds).toEqual(["a"]);
    expect(w.hooks.has("canvasTearDown")).toBe(true); // the second placement still listens
    w.fp.stop();
    expect((await second).ok).toBe(true);
  });
});
