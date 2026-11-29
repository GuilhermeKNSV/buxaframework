// @vitest-environment happy-dom
import { describe, it, expect, afterAll } from "vitest";

/**
 * Startup guard. The module's `init` hook is one long wiring function: when any line of it throws, Foundry
 * loads nothing of Buxa (owner report 2026-11-12: a settings menu was registered with a class Foundry refuses).
 * This runs the real `src/main.mjs` init against a stand-in Foundry that repeats the checks Foundry makes at
 * registration (client/helpers/client-settings.mjs registerMenu; DocumentSheetConfig.registerSheet), so a refused
 * registration or a crash during wiring fails here instead of in the owner's world.
 * It does not prove the module works in Foundry; it proves `init` runs to its end.
 */

/** Something that accepts any use: read, call, construct. For the parts of Foundry init only passes through. */
function anything() {
  const target = function () {};
  const cache = new Map();
  return new Proxy(target, {
    get(_t, prop) {
      // Usable in `for … of` and spreads, as an empty list.
      if (prop === Symbol.iterator) return function* empty() {};
      if (prop === "then" || typeof prop === "symbol") return undefined;
      if (!cache.has(prop)) cache.set(prop, anything());
      return cache.get(prop);
    },
    set(_t, prop, value) { cache.set(prop, value); return true; },
    apply: () => anything(),
    construct: () => anything()
  });
}
/** Known members answer for themselves; everything else is "anything". */
const withRest = (known) => new Proxy(known, { get: (t, prop) => (prop in t ? t[prop] : (t[prop] = typeof prop === "symbol" || prop === "then" ? undefined : anything())) });

class ApplicationV2 {
  static DEFAULT_OPTIONS = {};
  constructor(options = {}) { this.options = options; }
  async render() { return this; }
  async _renderFrame() { return document.createElement("div"); }
  _getHeaderControls() { return []; }
  async _prepareContext() { return {}; }
  async _onFirstRender() {}
  async _preRender() {}
  async _onRender() {}
  _onClose() {}
  _onPosition() {}
  _configureRenderParts() { return {}; }
  async minimize() {}
  bringToFront() {}
}
class FormApplication {}
class DocumentSheetV2 extends ApplicationV2 {}
class ActorSheetV2 extends DocumentSheetV2 {}
class ItemSheetV2 extends DocumentSheetV2 {}
class JournalEntrySheet extends DocumentSheetV2 {}

function fakeFoundry() {
  const hooks = { once: new Map(), on: [] };
  const menus = new Map();
  const settings = new Map();
  const sheets = [];
  const game = withRest({
    settings: withRest({
      menus,
      register(namespace, key, data) {
        if (!namespace || !key) throw new Error("You must specify both namespace and key portions of the setting");
        settings.set(`${namespace}.${key}`, data);
      },
      registerMenu(namespace, key, data) {
        if (!namespace || !key) throw new Error("You must specify both namespace and key portions of the menu");
        if (!((data.type?.prototype instanceof FormApplication) || (data.type?.prototype instanceof ApplicationV2))) {
          throw new Error("You must provide a menu type that is a FormApplication or ApplicationV2 instance or subclass");
        }
        menus.set(`${namespace}.${key}`, data);
      },
      get: (namespace, key) => structuredClone(typeof settings.get(`${namespace}.${key}`)?.default === "function" ? settings.get(`${namespace}.${key}`).default() : settings.get(`${namespace}.${key}`)?.default)
    }),
    i18n: { localize: (k) => k, format: (k) => k },
    // Not the active GM, no scene drawn: the startup sweeps and the canvas layers stay out of this test.
    user: withRest({ id: "u1", isGM: true, isActiveGM: false }),
    modules: { get: () => module },
    world: { id: "w" },
    system: { id: "dnd5e" }
  });
  const module = { api: null };
  const foundry = withRest({
    CONST: withRest({ KEYBINDING_PRECEDENCE: { PRIORITY: 1 } }),
    appv1: { api: { FormApplication } },
    applications: withRest({
      api: withRest({ ApplicationV2, DocumentSheetV2, HandlebarsApplicationMixin: (Base) => class extends Base { static PARTS = {}; } }),
      sheets: withRest({ ActorSheetV2, ItemSheetV2, journal: { JournalEntrySheet } }),
      apps: withRest({
        DocumentSheetConfig: {
          registerSheet(documentClass, scope, sheetClass, options) {
            if (!(sheetClass?.prototype instanceof ApplicationV2)) throw new Error("registerSheet: not an application class");
            sheets.push({ scope, sheetClass, options });
          }
        }
      }),
      instances: new Map()
    }),
    utils: withRest({ deepClone: (v) => structuredClone(v) })
  });
  return {
    hooks, menus, settings, sheets, module,
    globals: {
      game, foundry, CONFIG: anything(), ui: anything(), getDocumentClass: () => ({ create: async () => null }), canvas: withRest({ ready: false, scene: null }), PIXI: anything(),
      Hooks: {
        // Several "ready" (or "init") handlers may be registered: keep them all and run them all, in order.
        once: (name, fn) => {
          const list = hooks.once.get(name)?.list ?? [];
          list.push(fn);
          const all = (...args) => { for (const f of list) f(...args); };
          all.list = list;
          hooks.once.set(name, all);
        },
        on: (name, fn) => hooks.on.push({ name, fn }),
        off() {}, call: () => true, callAll: () => true
      }
    }
  };
}

const saved = {};
afterAll(() => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete globalThis[k]; else globalThis[k] = v; } });

describe("module startup", () => {
  it("the init hook runs to its end; every settings menu and sheet is a class Foundry accepts", async () => {
    const f = fakeFoundry();
    for (const [k, v] of Object.entries(f.globals)) { saved[k] = globalThis[k]; globalThis[k] = v; }
    await import("../src/main.mjs");
    const init = f.hooks.once.get("init");
    expect(typeof init).toBe("function");
    init();
    // The last thing init does is publish the API: reaching it means nothing threw on the way.
    expect(f.module.api).toBeTruthy();
    expect(typeof f.module.api.effects.apply).toBe("function");
    expect([...f.menus.keys()]).toEqual(["buxaframework.settings"]);
    expect(f.sheets).toHaveLength(4); // actor, NPC, item, journal (board 96 A)
    // Foundry opens a menu with `new type()` then `render(true)`: none of them may throw doing that.
    for (const menu of f.menus.values()) expect(() => new menu.type()).not.toThrow();
    // Choice settings carry their list (a dropdown in Foundry's settings).
    expect(Object.keys(f.settings.get("buxaframework.effectsShow").choices)).toContain("auto");
    // The ready hook wires what needs the live world (sockets, notices, startup checks): it must not throw either.
    const ready = f.hooks.once.get("ready");
    expect(typeof ready).toBe("function");
    expect(() => ready()).not.toThrow();
  }, 30000); // imports the whole module: slow when every test file runs at once
});
