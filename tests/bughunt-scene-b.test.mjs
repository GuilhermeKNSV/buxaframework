// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { createSceneAreas } from "../src/ui/scene/scene-areas.mjs";
import { createZonesPanel } from "../src/ui/scene/zones-panel.mjs";

// Bug hunt (2026-12-06, scene pass 2): each test failed before its fix.
describe("removing a linked teleport zone from the Zones panel", () => {
  it("unlinks its partner before deleting it", async () => {
    const order = [];
    const zone = { schemaVersion: 1, to: "b", type: "ask", text: "", button: "", fade: false };
    const r = { id: "a", name: "Door", parent: null, _source: { flags: { buxaframework: { zone } } }, delete: vi.fn(async () => { order.push("delete"); }) };
    const regions = Object.assign([r], { get: (id) => (id === "a" ? r : undefined) }); // a Collection iterates its documents
    const env = {
      document, canvas: { scene: { regions }, clientCoordinatesFromCanvas: (p) => p, regions: null },
      game: { user: { isGM: true } }, ui: {}, localStorage: null,
      foundry: { applications: { api: { DialogV2: { confirm: async () => true } } } }
    };
    const links = { unlink: vi.fn(async () => { order.push("unlink"); }), target: () => null, closePicker() {}, openPicker() {} };
    const panel = createZonesPanel({ env, gateway: {}, L: (k) => k, F: (k) => k, kindOf: () => "teleport", flagsOf: (x) => x._source.flags.buxaframework, stage: () => null, next: { get: () => "roleplay", set() {} }, links });
    panel.open();
    panel.pick("a");
    document.querySelector(".bxf-zonesui [data-zp-remove]").click();
    await vi.waitFor(() => expect(r.delete).toHaveBeenCalled());
    expect(order).toEqual(["unlink", "delete"]);
    panel.close();
  });
});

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
