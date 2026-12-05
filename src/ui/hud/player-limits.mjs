/**
 * What players may open (owner 2026-12-05, before the first session). With the world setting playersItemsTab off
 * (default), the Items sidebar tab is GM only: Foundry skips a Sidebar.TABS entry marked gmOnly for non-GM users
 * (client/applications/sidebar/sidebar.mjs, tab list built at render). The "setup" hook runs before the interface is
 * drawn (client/game.mjs setupGame: setup → initializeUI), so the change is in place for the first render.
 * The NPC sheet rule lives on the sheet itself (ui/sheets/sheet-classes.mjs, NpcSheet#isVisible).
 * deps: { env, moduleId }
 */
export function installPlayerLimits({ env, moduleId }) {
  env.Hooks.once("setup", () => {
    if (env.game.settings.get(moduleId, "playersItemsTab") === true) return;
    const Sidebar = env.foundry.applications.sidebar?.Sidebar;
    if (!Sidebar?.TABS?.items) return;
    Sidebar.TABS = Object.fromEntries(Object.entries(Sidebar.TABS).map(([k, v]) => [k, k === "items" ? { ...v, gmOnly: true } : v]));
  });
}
