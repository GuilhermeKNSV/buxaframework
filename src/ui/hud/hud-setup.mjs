import { MODULE_ID } from "../../data/module.mjs";
import { createTokenLayer } from "./token-layer.mjs";
import { setupTokenStacks } from "./token-stacks.mjs";

/**
 * Things drawn over the scene (boards 67 / 68): one HTML layer that follows the canvas, stack badges under tokens.
 * Call at init. → { layer, stacks }
 */
export function setupHud({ env, registry }) {
  const layer = createTokenLayer(env);
  const stacks = setupTokenStacks({ env, moduleId: MODULE_ID, layer, enabled: () => registry.get("stackBadges") !== false });
  env.Hooks.on("updateSetting", (s) => { if (s.key === `${MODULE_ID}.stackBadges`) stacks.drawAll(); });
  return { layer, stacks };
}
