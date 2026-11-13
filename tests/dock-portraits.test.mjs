import { describe, it, expect, vi } from "vitest";
import { createDockPortraits } from "../src/integrations/dock-portraits.mjs";

class Portrait {
  constructor(combatant) { this.combatant = combatant; }
  get img() { return this.combatant.img; }
}

function setup({ active = true, on = true } = {}) {
  const hooks = { once: {}, on: {} };
  const state = { on };
  const env = {
    game: { modules: { get: () => ({ active }) } },
    CONFIG: { combatTrackerDock: { CombatantPortrait: Portrait } },
    ui: { combatDock: { portraits: [], updateCombatants: vi.fn() } },
    Hooks: { once: (n, f) => { hooks.once[n] = f; }, on: (n, f) => { hooks.on[n] = f; } }
  };
  const listeners = {};
  const logger = { warn: vi.fn() };
  const dock = createDockPortraits({ env, enabled: () => state.on, events: { on: (n, f) => { listeners[n] = f; } }, logger });
  return { env, hooks, state, dock, listeners, logger };
}

describe("Combat Tracker Dock portraits (M10-5, R13, hotbar R52)", () => {
  const combatant = { img: "token.webp", actor: { img: "body.webp" } };
  it("shows the full-body image while on, the Dock's own choice when off", () => {
    const w = setup();
    expect(w.dock.start()).toBe(true);
    w.hooks.once.setup();
    const P = w.env.CONFIG.combatTrackerDock.CombatantPortrait;
    expect(new P(combatant).img).toBe("body.webp");
    w.state.on = false;
    expect(new P(combatant).img).toBe("token.webp");
    expect(new P({ img: "t.webp", actor: { img: "" } }).img).toBe("t.webp");
  });
  it("patches once, whichever of the Dock's init or setup comes first", () => {
    const w = setup();
    w.dock.start();
    w.hooks.once["combat-tracker-dock-init"](w.env.CONFIG.combatTrackerDock);
    const once = w.env.CONFIG.combatTrackerDock.CombatantPortrait;
    w.hooks.once.setup();
    expect(w.env.CONFIG.combatTrackerDock.CombatantPortrait).toBe(once);
  });
  it("redraws on a new full-body image or the setting changing (R52)", () => {
    const w = setup();
    w.dock.start();
    w.env.ui.combatDock.portraits = [{ combatant }];
    w.hooks.on.updateActor(combatant.actor, { img: "new.webp" });
    w.hooks.on.updateActor({ img: "x" }, { img: "y" });
    w.listeners["setting.changed"]({ key: "dockPortraits" });
    expect(w.env.ui.combatDock.updateCombatants).toHaveBeenCalledTimes(2);
  });
  it("does nothing without the module, and stands down when the Dock changed", () => {
    expect(setup({ active: false }).dock.start()).toBe(false);
    const w = setup();
    w.env.CONFIG.combatTrackerDock.CombatantPortrait = class {};
    w.dock.start();
    w.hooks.once.setup();
    expect(w.dock.patched()).toBe(false);
    expect(w.logger.warn).toHaveBeenCalledOnce();
  });
});
