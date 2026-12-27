import { createPrefs } from "../../services/prefs.mjs";
import { createMySettingsClass } from "../apps/my-settings.mjs";
import { registerSettingsRun } from "../apps/settings-runs.mjs";
import { installMyButton } from "./my-button.mjs";
import { installMusicBar } from "./music-bar.mjs";
import { installPlayerLimits } from "./player-limits.mjs";
import { installChatOnRoll } from "../chat/chat-on-roll.mjs";
import { createEqualizerClass, offerEqualizer } from "../sound/equalizer.mjs";

/**
 * Board 46 (owner 2026-11-14): player settings. Builds the prefs service, the My settings window and its on-screen
 * button, and applies the page-wide ones: hotbar and carousel size (CSS variables on <html>) and reduced animations
 * (class bxf-reduced-motion on <html>; Buxa's animations check it, motion.css stops CSS ones).
 * deps: { env, runtime: { events }, BuxaAppMixin, moduleId } → { prefs, open }
 */
export function setupPrefs({ env, runtime, BuxaAppMixin, moduleId }) {
  const prefs = createPrefs({
    get: (k) => env.game?.settings?.get(moduleId, k),
    set: (k, v) => env.game.settings.set(moduleId, k, v),
    events: runtime.events
  });
  installPlayerLimits({ env, moduleId }); // owner 2026-12-05: Items sidebar GM only unless allowed
  installChatOnRoll({ env, enabled: () => prefs.value("chatOnRoll") !== false });
  const root = env.document.documentElement;
  function apply() {
    root.style.setProperty("--bxf-hb-scale", String(prefs.value("hotbarSize") / 100));
    root.style.setProperty("--bxf-cr-scale", String(prefs.value("carouselSize") / 100));
    root.classList.toggle("bxf-reduced-motion", prefs.value("motion") === "reduced");
  }
  apply();
  runtime.events.on("prefs.changed", apply);
  // The GM changed a world default: everyone who did not change it follows.
  runtime.events.on("setting.changed", (p) => { if (String(p?.key).startsWith("pd")) { apply(); runtime.events.emit("prefs.changed", { id: null }); } });
  // Board 58 A: Equalize sound (from My settings, and offered once on first login).
  const Equalizer = createEqualizerClass(env.foundry.applications, BuxaAppMixin, { env });
  const openSound = () => Equalizer.open();
  const MySettings = createMySettingsClass(env.foundry.applications, BuxaAppMixin, { env, prefs, openSound });
  const open = () => MySettings.open();
  registerSettingsRun("mySettings", open);
  env.Hooks.once("ready", () => {
    const L = (k) => env.game.i18n.localize(k);
    let music = null;
    const my = installMyButton({ env, open, label: L("BUXA.My.Title"), after: () => music?.place() });
    music = installMusicBar({ env, anchor: () => my.element, labels: { mute: L("BUXA.MusicBar.Mute"), unmute: L("BUXA.MusicBar.Unmute"), volume: L("BUXA.MusicBar.Volume") } });
    offerEqualizer({ env, open: openSound });
  });
  return { prefs, open, openSound };
}

/** Reduced animations: the player's choice (My settings) or the system's. */
export const reducedMotion = (env) => env.document?.documentElement?.classList?.contains("bxf-reduced-motion") === true
  || env.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
