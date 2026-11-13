/**
 * Combat Tracker Dock portraits (M10-5; combat-death R13, hotbar-hud R52; owner Q5: yes). Optional.
 * Uses the Dock's own extension point: it builds portraits from `CONFIG.combatTrackerDock.CombatantPortrait`, whose
 * `img` getter picks the picture. Buxa swaps in a subclass that returns the actor's full-body image (the sheet
 * portrait, sheets R43) while the setting is on; otherwise the Dock's own choice stands.
 * - Missing module: nothing happens. A Dock version without that getter: left alone, with one logged note.
 * - The Dock does not follow actor changes, so a new full-body image or the setting turning off redraws its portraits.
 * Verified: modules/combat-tracker-dock 5.0.2 scripts/main.js (init: CONFIG.combatTrackerDock + hook
 * "combat-tracker-dock-init"), scripts/app/CombatantPortrait.js `get img()`, scripts/app/CombatDock.js `ui.combatDock`,
 * `updateCombatants()`.
 *
 * deps: { env, enabled() → boolean, events?, logger }
 */
export const DOCK_ID = "combat-tracker-dock";

export function createDockPortraits({ env, enabled, events = null, logger }) {
  let patched = false;

  function patch(cfg) {
    if (patched || !cfg?.CombatantPortrait) return false;
    const Base = cfg.CombatantPortrait;
    if (!Object.getOwnPropertyDescriptor(Base.prototype, "img")?.get) {
      logger.warn("Combat Tracker Dock changed (no portrait image getter); Buxa portraits are off.");
      return false;
    }
    cfg.CombatantPortrait = class BuxaDockPortrait extends Base {
      get img() {
        const body = enabled() ? this.combatant?.actor?.img : null;
        return body || super.img;
      }
    };
    patched = true;
    return true;
  }

  function refresh() {
    try { env.ui?.combatDock?.updateCombatants?.(); } catch (error) { logger.warn("Combat Tracker Dock portraits could not redraw", error); }
  }

  function start() {
    if (!env.game.modules?.get(DOCK_ID)?.active) return false;
    // Whichever comes first: the Dock's own init hook, or setup when the Dock already ran its init.
    env.Hooks.once(`${DOCK_ID}-init`, (cfg) => patch(cfg));
    env.Hooks.once("setup", () => patch(env.CONFIG.combatTrackerDock));
    env.Hooks.on("updateActor", (actor, changes) => {
      if (changes?.img !== undefined && env.ui?.combatDock?.portraits?.some((p) => p.combatant?.actor === actor)) refresh();
    });
    events?.on("setting.changed", (p) => { if (p?.key === "dockPortraits") refresh(); });
    return true;
  }

  return { start, patch, refresh, patched: () => patched };
}
