import { describe, it, expect, vi } from "vitest";

vi.mock("../src/ui/scene/map-buttons.mjs", () => ({ createMapButtons: () => ({ mount() {}, refresh() {}, redraw() {} }) }));
vi.mock("../src/ui/base/notices.mjs", () => ({ notices: { info() {}, warn() {}, error() {} } }));
const { setupButtons } = await import("../src/ui/scene/buttons-setup.mjs");

// Old button zones become map buttons when the GM opens the scene. Two quick canvasReady on the same scene must
// convert them once, not write the buttons twice.
describe("map buttons: zone conversion", () => {
  it("runs once per scene while a conversion is still going", async () => {
    const hooks = {};
    let release;
    const gate = new Promise((r) => { release = r; });
    const updates = [];
    const region = { id: "r1", name: "Door", bounds: { x: 0, y: 0, width: 100, height: 100 }, _source: { flags: { buxaframework: { area: { kind: "button" }, button: {} } } } };
    const sc = { id: "s1", regions: [region], _source: { flags: {} }, deleteEmbeddedDocuments: vi.fn(async () => {}) };
    const env = {
      canvas: { scene: sc },
      game: { users: { activeGM: { isSelf: true } }, user: { isGM: true }, i18n: { localize: (k) => k, format: (k) => k } },
      Hooks: { on: (h, fn) => { (hooks[h] ??= []).push(fn); } }
    };
    const gateway = { update: (doc, data) => { updates.push(data); return gate; } };
    const applications = { api: { ApplicationV2: class {}, HandlebarsApplicationMixin: (B) => B } };
    setupButtons({ env, gateway, registry: {}, loot: null, bagWindows: null, myActor: () => null, openJournal: () => {}, applications, BuxaAppMixin: (B) => class extends B {} });
    hooks.canvasReady.forEach((fn) => fn());
    hooks.canvasReady.forEach((fn) => fn());
    release();
    await new Promise((r) => setTimeout(r, 0));
    expect(updates.length).toBe(1);
    expect(sc.deleteEmbeddedDocuments).toHaveBeenCalledTimes(1);
  });
});
