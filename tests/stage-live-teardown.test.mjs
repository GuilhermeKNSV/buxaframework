import { describe, it, expect, vi, afterEach } from "vitest";
import { createStageLive } from "../src/ui/roleplay/stage-live.mjs";

// A pending stage redraw must not run after the canvas is torn down (it would read the old scene).
describe("stage live: canvas teardown", () => {
  afterEach(() => vi.useRealTimers());
  it("clears the pending sync timer", () => {
    vi.useFakeTimers();
    const hooks = {};
    let reads = 0;
    const env = {
      document: {},
      Hooks: { on: (h, fn) => { (hooks[h] ??= []).push(fn); } },
      game: { user: { isGM: false }, socket: { on: () => {} } },
      get canvas() { reads += 1; return null; }
    };
    const live = createStageLive({ env, gateway: {}, L: (k) => k, notify: { warn: () => {} } });
    live.mount();
    for (const fn of hooks.updateToken) fn();
    for (const fn of hooks.canvasTearDown) fn();
    reads = 0;
    vi.advanceTimersByTime(1000);
    expect(reads).toBe(0);
  });
});
