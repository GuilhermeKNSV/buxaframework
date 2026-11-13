import { describe, it, expect } from "vitest";
import { safeFxPath } from "../src/core/media/fx-path.mjs";
import { createSequencerFx } from "../src/integrations/sequencer-fx.mjs";

describe("Sequencer effects (scene-items R30)", () => {
  it("only safe relative media paths", () => {
    expect(safeFxPath("modules/JB2A_DnD5e/Library/Generic/Item/Glint.webm")).toBe(true);
    for (const bad of ["", "https://x/y.webm", "/abs/y.webm", "a/../b.webm", "modules/x.js", "C:/x.webm", null]) expect(safeFxPath(bad)).toBe(false);
  });
  it("silent without Sequencer, plays locally with it", () => {
    const calls = [];
    const chain = new Proxy({}, { get: (_t, k) => () => { calls.push(k); return chain; } });
    const env = { game: { modules: { get: () => ({ active: true }) } }, Sequence: function () { return { effect: () => chain }; } };
    const set = { lootFxOn: true, lootFxPlaced: "modules/a/b.webm" };
    createSequencerFx({ env, get: (k) => set[k] }).play("placed", { x: 1, y: 2 }, 100);
    expect(calls).toContain("locally");
    expect(calls.at(-1)).toBe("play");
    calls.length = 0;
    createSequencerFx({ env: { game: { modules: { get: () => null } } }, get: (k) => set[k] }).play("placed", { x: 1, y: 2 }, 100);
    expect(calls).toEqual([]);
  });
});
