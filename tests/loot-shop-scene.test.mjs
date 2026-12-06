// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { createLootShop } from "../src/integrations/loot-shop.mjs";

describe("loot shop: the price editor keeps the scene it was opened on", () => {
  it("saving after a scene change writes to the item's own scene; teardown closes the editor", async () => {
    const hooks = {};
    const boardEl = document.createElement("canvas");
    document.body.append(boardEl);
    const rec = { id: "R1", name: "Sword", rarity: "common", x: 0, y: 0, size: 50, price: null };
    const env = {
      document,
      canvas: { scene: { id: "S1" }, clientCoordinatesFromCanvas: (p) => p },
      game: { user: { isGM: true }, items: { contents: [] } },
      foundry: { utils: {} },
      Hooks: { on: (n, f) => { hooks[n] = f; } },
      setTimeout: () => 0
    };
    const shop = { inShop: () => true, setPrice: vi.fn(async () => ({ ok: true })), buy: vi.fn() };
    const ui = createLootShop({
      env, shop, sprites: () => new Map(), hit: () => rec, board: () => boardEl, openMenu: async () => "price",
      getEconomy: () => null, myActor: () => null, L: (k) => k, F: (k) => k, notify: vi.fn()
    });
    ui.start();
    expect(ui.rightClick({ target: boardEl, clientX: 1, clientY: 1 })).toBe(true);
    await Promise.resolve(); await Promise.resolve();
    const form = document.querySelector(".bxf-shopedit");
    expect(form).not.toBeNull();
    env.canvas.scene = { id: "S2" };
    form.querySelector("[data-shop='clear']").click();
    await Promise.resolve();
    expect(shop.setPrice).toHaveBeenCalledWith(expect.objectContaining({ sceneId: "S1", recordId: "R1" }));
    ui.rightClick({ target: boardEl, clientX: 1, clientY: 1 });
    await Promise.resolve(); await Promise.resolve();
    expect(document.querySelector(".bxf-shopedit")).not.toBeNull();
    hooks.canvasTearDown();
    expect(document.querySelector(".bxf-shopedit")).toBeNull();
  });
});
