import { MODULE_ID } from "../../data/module.mjs";
import { createTokenLayer } from "./token-layer.mjs";
import { setupTokenStacks } from "./token-stacks.mjs";
import { createGmToolbox } from "./gm-toolbox.mjs";
import { setupGmShortcut } from "./gm-shortcut.mjs";
import { giveIcon } from "../base/gives.mjs";
import { createTokenMenu } from "./token-menu.mjs";
import { createTokenPanels } from "./token-menu-panels.mjs";
import { createStatRoll } from "../sheets/stat-roll.mjs";
import { effectivePref, readMine } from "../../core/prefs/prefs.mjs";

/**
 * Things drawn over the scene (boards 67 / 68): one HTML layer that follows the canvas, stack badges under tokens,
 * and GM Shortcut (Alt tap, pins under tokens, the right-click toolbox). Call at init, once the services exist.
 * deps: { env, registry, gateway, effectRuntime, effects, progression, itemUse, explainUse(res), invTab }
 */
export function setupHud({ companions = null, env, registry, gateway, effectRuntime, effects, progression, itemUse, explainUse, invTab, openLooks = null, looks = null, actions = null, tokenStamps = null }) {
  const layer = createTokenLayer(env);
  const stacks = setupTokenStacks({ env, moduleId: MODULE_ID, layer, enabled: () => registry.get("stackBadges") !== false });
  env.Hooks.on("updateSetting", (s) => { if (s.key === `${MODULE_ID}.stackBadges`) stacks.drawAll(); });
  const toolbox = createGmToolbox({ env, moduleId: MODULE_ID, effectRuntime, effects, progression, giveIcon, float: (token, text, color, kind) => stacks.floatAt(token, text, color, kind) });
  const gms = setupGmShortcut({ env, moduleId: MODULE_ID, layer, toolbox, gateway, itemUse, explainUse, actions, badgesUnder: (id) => stacks.hasBadges(id) });
  invTab?.setExtraMenu(gms.menu);
  // Board 72 A: right-clicking a token opens the Buxa card instead of Foundry's token HUD (GM: every token; a player:
  // the tokens they own), also while GM Shortcut is on (one menu: its toolbox opens from the card's Give). "⋯" on the
  // card opens Foundry's HUD.
  const panels = createTokenPanels({ companions, env, moduleId: MODULE_ID, effectRuntime, gms, toolbox, itemUse, explainUse, openLooks, looks, tokenStamps, progression, statRoll: createStatRoll({ env, progression }) });
  // Kill / Retry / Loot for a downed NPC (board 72 A): only in the card. The kill canvas is made after the HUD (setKill).
  let killCanvas = null;
  const KILL_ICON = { kill: "skull", retry: "rotate-right", loot: "sack" };
  const tokenMenu = createTokenMenu({ env, progression, panels, actions, float: (token, text, color, kind) => stacks.floatAt(token, text, color, kind),
    killOf: (tokens) => {
      const s = tokens.length === 1 ? killCanvas?.stateFor(tokens[0]) : null;
      return s ? { kind: s, icon: KILL_ICON[s] ?? "skull", label: env.game.i18n.localize(`BUXA.Kill.${s}`) } : null;
    },
    onKill: async (tokens, close) => {
      const res = await killCanvas?.run(tokens[0]);
      if (res?.opened) close(); else tokenMenu.render();
    } });
  // My settings → "Right-click a token": Buxa's card (default) or Foundry's HUD; the GM sets the world default.
  const usesCard = () => {
    try { return effectivePref("tokenMenu", readMine(env.game.settings.get(MODULE_ID, "myPrefs")), env.game.settings.get(MODULE_ID, "pdTokenMenu")) !== "foundry"; } catch { return true; }
  };
  const proto = env.CONFIG?.Token?.objectClass?.prototype;
  if (proto?._onClickRight && !proto._onClickRight.bxfCard) {
    const original = proto._onClickRight;
    const wrapped = function (event, ...rest) {
      const mine = this.actor && (env.game.user?.isGM === true || this.actor.isOwner);
      if (!mine || !usesCard()) return original.call(this, event, ...rest);
      // As Foundry does: right-click also selects the token (Shift keeps the others selected).
      if (!this.controlled) this.control({ releaseOthers: !event?.shiftKey });
      event?.stopPropagation?.();
      if (!tokenMenu.open(this)) return original.call(this, event, ...rest);
      return undefined;
    };
    wrapped.bxfCard = true;
    proto._onClickRight = wrapped;
  }
  // Board 68: "takes damage" / "is healed" stack rules follow damage applied through dnd5e (chat buttons, token bars,
  // Buxa effects), on the client that applied it.
  env.Hooks.on("dnd5e.applyDamage", (actor, amount) => { if (Number.isFinite(amount) && amount !== 0) effectRuntime.react(actor, amount > 0 ? "damaged" : "healed"); });
  return { layer, stacks, toolbox, gms, tokenMenu, setKill: (kc) => { killCanvas = kc; return kc; } };
}
