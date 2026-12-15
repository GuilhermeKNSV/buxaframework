/**
 * Right-click menus of the sidebar lists (owner 2026-12-12): Foundry's rarely used entries are hidden, each group with
 * a Buxa setting to bring it back. Export / Import are hidden by default (one setting turned on); the others are
 * shown only when their setting is on. Delete always goes last. Pure: works on Foundry's menu entries ({ label }).
 */

/** Setting key → the Foundry labels it brings back (or, for menuHideExport, hides). */
export const MENU_GROUPS = Object.freeze({
  menuHideExport: Object.freeze(["SIDEBAR.Export", "SIDEBAR.Import", "FOLDER.Export", "COMPENDIUM.ImportAll"]),
  menuArt: Object.freeze(["ITEM.ViewArt", "SIDEBAR.CharArt", "SIDEBAR.TokenArt"]),
  // Ownership lives in each sheet's ⋮ menu and on the Configure window's Access page.
  menuOwnership: Object.freeze(["OWNERSHIP.Configure"]),
  menuClearFolder: Object.freeze(["FOLDER.Clear"]),
  menuSceneExtras: Object.freeze(["SCENE.Preload", "SCENE.GenerateThumb", "PLAYLIST.Preload"])
});
export const MENU_SETTINGS = Object.freeze(Object.keys(MENU_GROUPS));
/** Defaults: export/import hidden; every other group hidden (its "show" setting off). */
export const MENU_DEFAULTS = Object.freeze({ menuHideExport: true, menuArt: false, menuOwnership: false, menuClearFolder: false, menuSceneExtras: false });

const LAST = new Set(["SIDEBAR.Delete", "FOLDER.Delete", "FOLDER.Remove"]);

/** The labels hidden with these settings. prefs: { [settingKey]: boolean } (missing = default). */
export function hiddenLabels(prefs = {}) {
  const on = (k) => (prefs[k] === undefined ? MENU_DEFAULTS[k] : prefs[k] === true);
  const out = new Set();
  if (on("menuHideExport")) for (const l of MENU_GROUPS.menuHideExport) out.add(l);
  for (const k of MENU_SETTINGS) if (k !== "menuHideExport" && !on(k)) for (const l of MENU_GROUPS[k]) out.add(l);
  return out;
}

const labelOf = (o) => o?.label ?? o?.name ?? "";
const ALL = new Set(Object.values(MENU_GROUPS).flat());
const WRAPPED = Symbol("bxfTrim");

/**
 * The menu with each hideable entry checking the settings when the menu opens (a switch needs no reload), Delete /
 * Remove last. prefs: () => { [settingKey]: boolean }. The input is not changed; entries that never hide are the same objects.
 */
export function trimMenu(options, prefs = () => ({})) {
  const get = typeof prefs === "function" ? prefs : () => prefs;
  const wrap = (o) => {
    const label = labelOf(o);
    if (!o || o[WRAPPED] || !ALL.has(label)) return o;
    const was = o.visible ?? o.condition;
    const out = { ...o, [WRAPPED]: true, visible: (...args) => !hiddenLabels(get()).has(label) && (typeof was === "function" ? Boolean(was(...args)) : was !== false) };
    delete out.condition;
    return out;
  };
  const list = (options ?? []).map(wrap);
  return [...list.filter((o) => !LAST.has(labelOf(o))), ...list.filter((o) => LAST.has(labelOf(o)))];
}

/** In place, for Foundry's get…ContextOptions hooks (they hand over the array to change). */
export function trimMenuInPlace(options, prefs = () => ({})) {
  if (!Array.isArray(options)) return options;
  options.splice(0, options.length, ...trimMenu(options, prefs));
  return options;
}
