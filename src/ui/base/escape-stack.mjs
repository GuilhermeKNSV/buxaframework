/**
 * Escape, one thing at a time (owner 2026-11-12). Foundry's own Escape closes every open window at once and opens
 * the main menu when none is open (client/helpers/interaction/client-keybindings.mjs #onDismiss). Buxa steps in
 * first, on the window's capture phase (before Foundry's KeyboardManager, keyboard-manager.mjs:26):
 *   1. a registered Buxa layer (open folder panels, a selection) is dismissed;
 *   2. else the front-most window is closed, only that one;
 *   3. else Foundry's own Escape runs (context menu, tour, release tokens, main menu).
 * Typing in a field keeps Escape for that field.
 */
const layers = new Set();

/** fn(event) → true when it dismissed something. Returns an unregister function. */
export function onEscape(fn) {
  layers.add(fn);
  return () => layers.delete(fn);
}

/** The window that would close: framed, rendered, not minimised, highest z-index. Pure over the given list. */
export function frontWindow(apps) {
  let best = null;
  let top = -Infinity;
  for (const app of apps) {
    if (!app?.rendered || !app.hasFrame || app.minimized) continue;
    const z = Number(app.element?.style?.zIndex) || Number(app.position?.zIndex) || 0;
    if (z >= top) { top = z; best = app; }
  }
  return best;
}

export function installEscapeStack(env) {
  env.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.repeat || e.defaultPrevented) return;
    if (e.target.closest?.("input, textarea, select, [contenteditable]")) return;
    // Foundry's own menus and drags keep their Escape.
    if (env.ui?.menu?.rendered || env.ui?.context?.element || env.canvas?.currentMouseManager) return;
    let handled = false;
    for (const fn of [...layers].reverse()) { if (fn(e)) { handled = true; break; } }
    if (!handled) {
      const apps = [...(env.foundry.applications.instances?.values() ?? [])]
        .filter((a) => !(env.foundry.applications.apps?.av?.CameraPopout && a instanceof env.foundry.applications.apps.av.CameraPopout));
      const app = frontWindow(apps);
      if (app) { app.close({ closeKey: true }); handled = true; }
    }
    if (handled) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
}
