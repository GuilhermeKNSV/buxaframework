import { describe, it, expect, vi } from "vitest";
import { createNamedZones } from "../src/ui/scene/named-zones.mjs";

const M = "buxaframework";

describe("named zones: a move replaced mid-animation (bug hunt 2026-12-06)", () => {
  it("announces once and records 'first time only' once", async () => {
    const shown = [];
    const document = {
      querySelector: () => null,
      createElement: () => ({ style: { setProperty() {} }, setAttribute() {}, addEventListener() {}, remove() {} }),
      body: { append: (el) => shown.push(el) }
    };
    const hooks = {};
    const setFlag = vi.fn(async () => {});
    const region = { id: "r1", uuid: "Scene.S.Region.r1", name: "Old Mill", _source: { flags: { [M]: { area: { schemaVersion: 1, kind: "named", named: { once: true } } } } } };
    let release;
    const anim = new Promise((res) => { release = res; });
    const tokenDoc = { id: "t1", regions: [], parent: { regions: new Map([["r1", region]]) }, object: { movementAnimationPromise: anim }, movement: { id: "m1" } };
    const env = { document, setTimeout: () => 0, foundry: {}, canvas: null, Hooks: { on: (h, fn) => { hooks[h] = fn; } }, game: { user: { getFlag: () => [], setFlag } } };
    createNamedZones({ env }).mount();
    const user = { isSelf: true };
    const first = hooks.moveToken(tokenDoc, { id: "m1" }, {}, user);
    tokenDoc.movement = { id: "m2" };
    const second = hooks.moveToken(tokenDoc, { id: "m2" }, {}, user);
    tokenDoc.regions = [region];
    release();
    await Promise.all([first, second]);
    expect(shown).toHaveLength(1);
    expect(setFlag).toHaveBeenCalledTimes(1);
  });
});
