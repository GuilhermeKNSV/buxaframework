/**
 * Which shortcuts may reach the map while someone is working in a window (owner 2026-12-26: Delete meant for a text
 * box deleted the token that happened to be selected). Foundry only holds shortcuts back while a text box has focus;
 * a click on a button, or a redraw, loses that focus and the key goes to the map. Pure.
 */

/** They change or remove things on the map, or copy them. */
const CHANGES = new Set(["delete", "cut", "paste"]);
/** Harmless once the mouse is back over the map (taking back the last change is often pressed right after a menu). */
const ANYWHERE = new Set(["dismiss", "pushToTalk", "focusChat", "highlight"]);
/** Buxa's own keys that press a skill or an item. */
const PRESSES = /^(hotbarSlot|swapWeaponSet)/;

/**
 * action: { namespace, name } (a Foundry keybinding) · at: what the last press was in, or null for the map
 *   { over: the mouse is still over it, play: a creature's sheet or the hotbar (people walk with the keys there) }
 * → true when the shortcut must not run
 */
export function heldBack(action, at) {
  if (!at) return false;
  const core = action?.namespace === "core";
  const name = String(action?.name ?? "");
  if (core && ANYWHERE.has(name)) return false;
  if (core && CHANGES.has(name)) return true;
  if (!at.over) return false;
  if (at.play) return core && ["undo", "copy", "selectAll"].includes(name);
  return core || PRESSES.test(name);
}
