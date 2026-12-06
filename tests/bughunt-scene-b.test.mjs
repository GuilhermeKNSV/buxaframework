import { describe, it, expect, vi } from "vitest";
import { createSceneAreas } from "../src/ui/scene/scene-areas.mjs";

// Bug hunt (2026-12-06, scene pass 2): each test failed before its fix.
function areas() {
  const hooks = {};
  const env = {
    document: { addEventListener() {}, querySelector: () => null },
    game: { user: { isGM: false, getFlag: () => [] }, users: [] },
    canvas: { scene: null },
    Hooks: { on: (h, fn) => { (hooks[h] ??= []).push(fn); } }
  };
  const a = createSceneAreas({ env, gateway: {}, L: (k) => k, F: (k) => k, notify: { warn() {}, info() {} } });
  a.mount();
  const fire = (h, ...args) => (hooks[h] ?? []).forEach((fn) => fn(...args));
  return { fire };
}

describe("roleplay zone deleted under a standing token", () => {
  it("redraws the open sheet so its locked inventory opens again", () => {
    const { fire } = areas();
    const render = vi.fn();
    const tokenDoc = { actor: { sheet: { rendered: true, render } } };
    fire("updateToken", tokenDoc, { _regions: [] });
    expect(render).toHaveBeenCalledTimes(1);
    fire("updateToken", tokenDoc, { name: "x" });
    expect(render).toHaveBeenCalledTimes(1);
  });
});
