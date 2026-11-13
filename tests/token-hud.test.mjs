// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { leanTokenHud, installTokenHud } from "../src/integrations/token-hud.mjs";

const hud = () => {
  const el = document.createElement("form");
  el.innerHTML = `<div class="col left"><div class="attribute elevation"><input name="elevation"></div><button data-action="sort"></button><button data-action="locked"></button><button data-action="config"></button></div>
    <div class="col right"><button data-action="visibility"></button><button data-action="togglePalette" data-palette="effects"></button><div class="palette status-effects" data-palette="effects"></div>
    <button data-action="togglePalette" data-palette="movementActions"></button><div class="palette palette-list" data-palette="movementActions"></div><button data-action="target"></button><button data-action="combat"></button></div>`;
  return el;
};

describe("lean token right-click menu (owner 2026-11-13)", () => {
  it("removes elevation, lock, status effects and movement action; keeps the rest", () => {
    const el = hud();
    expect(leanTokenHud(el)).toBe(6);
    expect([...el.querySelectorAll("[data-action]")].map((b) => b.dataset.action)).toEqual(["sort", "config", "visibility", "target", "combat"]);
  });
  it("setting off keeps Foundry's full menu", () => {
    const hooks = {};
    const state = { on: false };
    installTokenHud({ env: { HTMLElement, Hooks: { on: (n, f) => { hooks[n] = f; } } }, enabled: () => state.on });
    const el = hud();
    hooks.renderTokenHUD({}, el);
    expect(el.querySelector('[data-action="locked"]')).not.toBeNull();
    state.on = true;
    hooks.renderTokenHUD({}, el);
    expect(el.querySelector('[data-action="locked"]')).toBeNull();
  });
});
