/**
 * Escape, one thing at a time (owner 2026-11-12). Foundry's own Escape closes every open window at once and opens
 * the main menu when none is open (client/helpers/interaction/client-keybindings.mjs #onDismiss). Buxa steps in
 * first, on the window's capture phase (before Foundry's KeyboardManager, keyboard-manager.mjs:26):
 *   1. a registered Buxa layer (open folder panels, a selection) is dismissed;
 *   2. else the front-most window goes one step back (its `stepBack()` → true: a tool put down, a pick cleared), or
 *      is closed when it has no step left, only that one;
 *   3. else Foundry's own Escape runs (context menu, tour, release tokens, main menu).
 * Typing (owner 2026-12-26: Escape did nothing there): a box that uses Escape itself keeps it; a search is cleared; a
 * long text is left; any other box saves what was typed and its window closes.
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

const FIELD = "input, textarea, select, [contenteditable]";
const LONG = "textarea, [contenteditable], prose-mirror";

export function installEscapeStack(env) {
  const allApps = () => [...(env.foundry.applications.instances?.values() ?? [])]
    .filter((a) => !(env.foundry.applications.apps?.av?.CameraPopout && a instanceof env.foundry.applications.apps.av.CameraPopout));
  /** The top layer, else one window. first: the window the typing was in. */
  const dismiss = (e, first = null) => {
    if (!first) for (const fn of [...layers].reverse()) if (fn(e)) return true;
    const app = first ?? frontWindow(allApps());
    if (!app) return false;
    if (!first && app.stepBack?.()) return true;
    app.close({ closeKey: true });
    return true;
  };
  let had = "";
  env.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.repeat || e.defaultPrevented) return;
    // Some searches empty themselves on Escape: what they held before decides, so one press never does two things.
    if (e.target.closest?.(FIELD)) { had = e.target.value ?? ""; return; }
    // Foundry's own menus and drags keep their Escape.
    if (env.ui?.menu?.rendered || env.ui?.context?.element || env.canvas?.currentMouseManager) return;
    if (dismiss(e)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  // Last in line, after every box had its chance to use the key itself.
  env.addEventListener("keydown", (e) => {
    const field = e.key === "Escape" && !e.repeat && !e.defaultPrevented && !e.isComposing && e.target.closest?.(FIELD);
    if (!field || !field.isConnected || env.ui?.context?.element) return;
    const app = allApps().find((a) => a.rendered && a.hasFrame && a.element?.contains(field));
    const layer = field.closest(".bxf-dir-panels, .bxf-dir, .bxf-float");
    if (!app && !layer) return;
    e.preventDefault();
    if (field.type === "search" && had) {
      field.value = "";
      field.dispatchEvent(new env.Event("input", { bubbles: true }));
      return;
    }
    field.blur();
    if (field.matches(LONG) || !app) return;
    dismiss(e, app);
  });
}
