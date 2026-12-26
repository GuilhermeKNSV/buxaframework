import { modWords } from "../base/item-menu.mjs";

/**
 * An item's rolls as rows of the right-click menu (board 127, menu 1), the same on the hotbar and in the inventory:
 * the name rolls it as the GM set it; Adv · Dis · + beside it roll it that way once.
 * rolls: ui/hotbar/slot-state stateOf().rolls → item-menu entries (keys `${prefix}${rollId}`)
 */
export function rollRows(rolls, { L, prefix = "roll:", drag = false, only = "" } = {}) {
  const words = modWords(L);
  return rolls.map((r) => ({
    key: `${prefix}${r.id}`, label: only && rolls.length === 1 ? only : r.name, detail: [r.dice, r.cost].filter(Boolean).join(" · "), short: r.short ? L("BUXA.RollPick.Short") : "",
    mods: r.rolls || r.test ? { lit: r.lit, words } : null, drag: drag && rolls.length > 1
  }));
}
