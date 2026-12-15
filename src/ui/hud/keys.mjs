/**
 * Buxa's keys (registered at init; each can be changed in My settings or Foundry's Controls).
 * - rotateItem (R): turns a dragged item (inventory R50); only while dragging, then it wins over Foundry's R.
 * - hotbarSlot1…10 (1–0): the open hotbar tab's first ten slots (M8, owner Q1).
 * - swapWeaponSet (X): every slot with loadouts moves on.
 * - toggleInventory (I, board 46, owner 2026-11-14): your sheet on its Inventory tab; press again to close.
 *   The sheet itself is Foundry's own "characterSheet" key (C), shown in My settings too.
 * handlers: { rotate(), slot(index) → boolean, swap() → boolean }
 */
import { TAB_KEYS, tabKeyStep } from "../../core/prefs/keys.mjs";

export function registerBuxaKeys({ game, foundry, handlers }) {
  const P = foundry.CONST.KEYBINDING_PRECEDENCE;
  game.keybindings.register("buxaframework", "rotateItem", {
    name: "BUXA.Keys.Rotate.Name", hint: "BUXA.Keys.Rotate.Hint", editable: [{ key: "KeyR" }], precedence: P.PRIORITY,
    onDown: () => handlers.rotate()
  });
  for (let n = 1; n <= 10; n++) {
    game.keybindings.register("buxaframework", `hotbarSlot${n}`, {
      name: game.i18n.format?.("BUXA.Keys.Slot.Name", { n }) ?? `Hotbar slot ${n}`, editable: [{ key: `Digit${n % 10}` }], precedence: P.PRIORITY,
      onDown: () => handlers.slot(n - 1) ?? false
    });
  }
  game.keybindings.register("buxaframework", "swapWeaponSet", {
    name: "BUXA.Keys.SwapSet.Name", hint: "BUXA.Keys.SwapSet.Hint", editable: [{ key: "KeyX" }],
    onDown: () => handlers.swap()
  });
  game.keybindings.register("buxaframework", "toggleInventory", {
    name: "BUXA.Keys.Inventory.Name", hint: "BUXA.Keys.Inventory.Hint", editable: [{ key: "KeyI" }], precedence: P.PRIORITY,
    onDown: () => toggleInventory(globalThis) !== null
  });
  // Owner 2026-12-13: GM-only keys to open a sidebar tab (Combat, Chat…); set in My settings, none by default.
  for (const k of TAB_KEYS) {
    game.keybindings.register("buxaframework", k.action, {
      name: `BUXA.My.Key.${k.label}`, editable: [], restricted: true,
      onDown: () => toggleTab(globalThis, k.tab)
    });
  }
}

/** Opens a sidebar tab (expanding the sidebar); the same key again closes it. False when the tab does not exist. */
export function toggleTab(env, tab) {
  const bar = env.ui?.sidebar;
  if (!bar || !env.game.user.isGM || !(tab in (env.foundry.applications.sidebar.Sidebar.TABS ?? {}))) return false;
  if (tabKeyStep({ active: bar.tabGroups?.primary, expanded: bar.expanded }, tab) === "collapse") bar.collapse();
  else { bar.changeTab(tab, "primary"); if (!bar.expanded) bar.expand(); }
  return true;
}

/**
 * Like Foundry's Game#toggleCharacterSheet (game.mjs: one controlled token's actor, else the user's character), but
 * on the Inventory tab: closed → opens there; open on another tab → switches; open on Inventory → closes.
 * The sheet's tabs are switched the way a click does (data-bxf-tab, ui/base/tab-state).
 */
export function toggleInventory(env) {
  const token = env.canvas?.ready && env.canvas.tokens.controlled.length === 1 ? env.canvas.tokens.controlled[0] : null;
  const actor = token?.actor ?? env.game.user.character;
  const sheet = actor?.isOwner ? actor.sheet : null;
  if (!sheet) return null;
  const tab = () => sheet.element?.querySelector?.('nav [data-bxf-tab="inventory"]');
  if (sheet.rendered && !sheet.minimized && tab()?.classList.contains("is-active")) { sheet.close(); return sheet; }
  if (sheet.rendered) {
    if (sheet.minimized) sheet.maximize();
    tab()?.click();
    sheet.bringToFront?.();
    return sheet;
  }
  Promise.resolve(sheet.render({ force: true })).then(() => tab()?.click());
  return sheet;
}
