import { MODULE_ID } from "../../data/module.mjs";
import { createTokenLayer } from "./token-layer.mjs";
import { setupTokenStacks } from "./token-stacks.mjs";
import { createGmToolbox } from "./gm-toolbox.mjs";
import { setupGmShortcut } from "./gm-shortcut.mjs";
import { giveIcon } from "../base/gives.mjs";

/**
 * Things drawn over the scene (boards 67 / 68): one HTML layer that follows the canvas, stack badges under tokens,
 * and GM Shortcut (Alt tap, pins under tokens, the right-click toolbox). Call at init, once the services exist.
 * deps: { env, registry, gateway, effectRuntime, effects, progression, itemUse, explainUse(res), invTab }
 */
export function setupHud({ env, registry, gateway, effectRuntime, effects, progression, itemUse, explainUse, invTab }) {
  const layer = createTokenLayer(env);
  const stacks = setupTokenStacks({ env, moduleId: MODULE_ID, layer, enabled: () => registry.get("stackBadges") !== false });
  env.Hooks.on("updateSetting", (s) => { if (s.key === `${MODULE_ID}.stackBadges`) stacks.drawAll(); });
  const toolbox = createGmToolbox({ env, moduleId: MODULE_ID, effectRuntime, effects, progression, giveIcon, float: (token, text, color, kind) => stacks.floatAt(token, text, color, kind) });
  const gms = setupGmShortcut({ env, moduleId: MODULE_ID, layer, toolbox, gateway, itemUse, explainUse, badgesUnder: (id) => stacks.hasBadges(id) });
  invTab?.setExtraMenu(gms.menu);
  // Board 68: "takes damage" / "is healed" stack rules follow damage applied through dnd5e (chat buttons, token bars,
  // Buxa effects), on the client that applied it.
  env.Hooks.on("dnd5e.applyDamage", (actor, amount) => { if (Number.isFinite(amount) && amount !== 0) effectRuntime.react(actor, amount > 0 ? "damaged" : "healed"); });
  return { layer, stacks, toolbox, gms };
}
