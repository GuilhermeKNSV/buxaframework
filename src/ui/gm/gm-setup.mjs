import { createGmActions } from "./gm-actions.mjs";
import { createGmDrawer } from "./gm-drawer.mjs";
import { createItemsPage } from "./page-items.mjs";
import { createPartyPage } from "./page-party.mjs";
import { createWorldPage } from "./page-world.mjs";
import { notices } from "../base/notices.mjs";

/**
 * Puts the GM drawer together (board 122 A). Zones and Buttons bring their own pages, made where zones and map buttons live.
 * deps: { env, registry, loot, lootCanvas, tools (integrations/loot-tools), sheets (ui/sheets/sheet-classes), vision,
 *   progression, effectRuntime, open: { settings, effects, layout } }
 */
export function mountGmDrawer({ env, registry, loot, lootCanvas, tools, sheets, vision, progression, effectRuntime, open }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const actions = createGmActions({ env, vision, progression, effectRuntime, registry, open });
  const drawer = createGmDrawer({
    env,
    pages: [
      createItemsPage({ env, loot, tools, L, F, notify: notices.notify, hit: (x, y) => lootCanvas.hit(x, y), reveal: { show: () => lootCanvas.showOverlay(), hide: () => lootCanvas.hideOverlay() } }),
      sheets?.zonesPage, sheets?.buttons?.page,
      createPartyPage({ env, L, F, actions, effectRuntime, state: (a) => { try { return progression.state(a); } catch { return null; } } }),
      createWorldPage({ env, L, F, actions, lootRules: () => registry.get("lootRules"), hideRolls: sheets?.hideRolls, summons: sheets?.summons })
    ].filter(Boolean)
  });
  drawer.mount();
  return drawer;
}
