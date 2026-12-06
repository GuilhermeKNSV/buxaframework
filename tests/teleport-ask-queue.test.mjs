import { describe, it, expect } from "vitest";
import { createTeleportZones } from "../src/integrations/teleport-zones.mjs";

const M = "buxaframework";

describe("teleport asks: several tokens entering zones together (bug hunt 2026-12-06)", () => {
  function world() {
    const shown = [];
    const mkEl = () => {
      const el = { style: {}, listeners: [], addEventListener: (_t, fn) => el.listeners.push(fn), remove: () => { const i = shown.indexOf(el); if (i >= 0) shown.splice(i, 1); } };
      return el;
    };
    const zoneFlag = (to) => ({ [M]: { zone: { schemaVersion: 1, to, type: "ask", text: "", button: "", fade: false } } });
    const scene = { id: "A" };
    const door = { id: "door", _source: { flags: zoneFlag("hall") } };
    const gate = { id: "gate", _source: { flags: zoneFlag("yard") } };
    scene.regions = [door, gate];
    const mk = (id) => ({ id, parent: scene, regions: [], object: { center: { x: 0, y: 0 }, y: 0 } });
    const t1 = mk("t1");
    const t2 = mk("t2");
    scene.tokens = new Map([["t1", t1], ["t2", t2]]);
    const hooks = {};
    const env = {
      document: { createElement: mkEl, body: { append: (el) => shown.push(el) }, querySelector: () => null },
      canvas: { scene, clientCoordinatesFromCanvas: (p) => p },
      game: { user: { id: "p1", isGM: false } },
      Hooks: { on: (h, fn) => { (hooks[h] ??= []).push(fn); } },
      setTimeout, clearTimeout, console: { warn() {} }
    };
    const tp = createTeleportZones({ env, L: (k) => k, notify: () => {} });
    tp.mount();
    const move = async (t) => { for (const fn of hooks.moveToken) fn(t, {}, {}, { isSelf: true }); await new Promise((r) => setTimeout(r, 0)); };
    const stay = (el) => el.listeners[0]({ target: { closest: () => ({ dataset: { tpz: "stay" } }) } });
    return { shown, t1, t2, door, gate, move, stay };
  }

  it("each token asks in turn", async () => {
    const w = world();
    w.t1.regions = [w.door];
    w.t2.regions = [w.gate];
    await w.move(w.t1);
    await w.move(w.t2);
    expect(w.shown).toHaveLength(1);
    const first = w.shown[0];
    w.stay(first);
    expect(w.shown).toHaveLength(1);
    expect(w.shown[0]).not.toBe(first);
    w.stay(w.shown[0]);
    expect(w.shown).toHaveLength(0);
  });

  it("a waiting token that left its zone is not asked", async () => {
    const w = world();
    w.t1.regions = [w.door];
    w.t2.regions = [w.gate];
    await w.move(w.t1);
    await w.move(w.t2);
    w.t2.regions = [];
    await w.move(w.t2);
    w.stay(w.shown[0]);
    expect(w.shown).toHaveLength(0);
  });
});
