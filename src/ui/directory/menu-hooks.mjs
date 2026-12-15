import { MODULE_ID } from "../../data/module.mjs";
import { MENU_SETTINGS, trimMenuInPlace } from "../../core/directory/menu-trim.mjs";

/** The menu settings as they are now (read each time a menu opens). */
export const menuPrefs = (env) => () => Object.fromEntries(MENU_SETTINGS.map((k) => {
  try { return [k, env.game.settings.get(MODULE_ID, k)]; } catch { return [k, undefined]; }
}));

/** Foundry's own lists (journals, tables, playlists, cards, macros, compendiums, folders) get the same trim. */
const HOOKS = ["getFolderContextOptions", "getJournalEntryContextOptions", "getRollTableContextOptions", "getPlaylistContextOptions",
  "getCardsContextOptions", "getMacroContextOptions", "getCompendiumContextOptions", "getAdventureContextOptions",
  "getActorContextOptions", "getItemContextOptions", "getSceneContextOptions"];

export function setupMenuTrim(env) {
  const prefs = menuPrefs(env);
  for (const h of HOOKS) env.Hooks.on(h, (_app, options) => { trimMenuInPlace(options, prefs); });
}
