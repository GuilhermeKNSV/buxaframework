// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { createLifecycle } from "../src/services/lifecycle.mjs";
import { createProgressionFx } from "../src/integrations/progression-fx.mjs";

// Each level-up / rebirth effect used to leave its cleanup in the lifecycle scope for good.
describe("progression fx: ended effects leave nothing in the scope", () => {
  it("the scope goes back to its listeners once the effects end", () => {
    let frames = [];
    const timers = { requestAnimationFrame: (fn) => { frames.push(fn); return frames.length; }, cancelAnimationFrame: () => {} };
    const lifecycle = createLifecycle({ env: timers });
    let now = 0;
    let tearDown = null;
    const token = { id: "tk", actor: { uuid: "Actor.a" }, document: { hidden: false }, center: { x: 0, y: 0 }, w: 100, h: 100, scene: {}, destroyed: false };
    const env = {
      document, performance: { now: () => now }, matchMedia: () => ({ matches: true }),
      canvas: { tokens: { placeables: [token] }, clientCoordinatesFromCanvas: (p) => p, stage: { scale: { x: 1 } } },
      game: { i18n: { localize: (k) => k }, socket: { on: () => {}, off: () => {}, emit: () => {} } },
      Hooks: { on: (_h, fn) => { tearDown = fn; return 1; }, off: () => {} }
    };
    const fx = createProgressionFx({ env, events: { on: () => () => {} }, lifecycle, getConfig: () => ({}), logger: { debug: () => {} } });
    fx.start();
    const base = lifecycle.report()[0].size;
    for (let i = 0; i < 5; i++) {
      fx.play({ id: `e${i}`, type: "rebirth", actorUuid: "Actor.a", sceneId: null, value: 1, name: "Str", rarity: "rare" });
      now += 5000; // past the effect's time: the next frame ends it
      const run = frames; frames = [];
      run.forEach((f) => f(now));
    }
    tearDown();
    expect(lifecycle.report()[0].size).toBe(base);
    expect(document.querySelectorAll(".bxf-scenefx").length).toBe(0);
  });
});
