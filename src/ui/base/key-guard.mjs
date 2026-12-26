import { heldBack } from "../../core/keys/map-keys.mjs";
import { installEscapeStack } from "./escape-stack.mjs";

/**
 * Keeps the map's shortcuts away while someone works in a window, a folder or the sidebar (owner 2026-12-26).
 * It remembers where the last press was; Foundry's list of matching shortcuts is filtered with that. Releasing a key
 * is never held back, so a key held down on the map always stops.
 * Verified V14: KeyboardManager._getMatchingActions(context) (client/helpers/interaction/keyboard-manager.mjs:300).
 */
const ROOT = ".application, #sidebar, dialog, .bxf-dir-panels, .bxf-float, .bxf-imenu, #context-menu";
/** On the map itself, or tools for it. */
const MAP = "#hud, #scene-controls, #scene-navigation, #board";
const PLAY = "#hotbar, .sheet.actor, [data-bxf-play]";

let root = null;
let over = null;

/** The window, panel or sidebar tab the last press was in; null on the map (or when that window is gone). */
export const pressedIn = () => (root?.isConnected && root.getClientRects?.().length !== 0 ? root : null);

export function rootOf(target) {
  if (!target?.closest || target.closest(MAP)) return null;
  // The sidebar's own list counts on its own, so its keys know which list was clicked.
  return target.closest("[data-bxf-dir-of]") ?? target.closest(ROOT);
}

export function installKeyGuard(env) {
  env.addEventListener("pointerdown", (e) => { root = rootOf(e.target); over = e.target; }, true);
  env.addEventListener("pointermove", (e) => { over = e.target; }, { capture: true, passive: true });
  const KM = env.foundry.helpers.interaction.KeyboardManager;
  const was = KM._getMatchingActions;
  KM._getMatchingActions = function (context) {
    const list = was.call(this, context);
    const at = context?.up ? null : pressedIn();
    if (!at || !list.length) return list;
    const where = { over: at.contains(over), play: at.matches(PLAY) };
    // A macro under the mouse in Foundry's hotbar is cleared with Delete.
    const macro = Boolean(env.ui?.hotbar?._hover);
    return list.filter((a) => (macro && a.name === "delete") || !heldBack(a, where));
  };
}

/** Everything about keys and windows: Escape closes one thing at a time, and the map's keys stay on the map. */
export function installKeys(env) { installEscapeStack(env); installKeyGuard(env); }
