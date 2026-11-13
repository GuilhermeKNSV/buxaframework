import { MODULE_ID } from "../../data/module.mjs";
import { readPlacements } from "../../core/inventory/board.mjs";
import { readBags } from "../../core/storage/storage.mjs";
import { notices } from "../base/notices.mjs";

/**
 * Reveal source item (M11b; directories R23; board 39). A breakdown line names the item that gives the bonus;
 * clicking it shows that exact item (by id, never by name): the sheet goes to its Inventory, opens and unfolds the
 * bags it sits in, scrolls to it and flashes it.
 */

/** The bags an item sits in, innermost first (bags: itemId → { bag, comp }); stops on a cycle. */
export function bagChain(bags, itemId) {
  const out = [];
  const seen = new Set([itemId]);
  let cur = bags?.[itemId]?.bag ?? null;
  while (cur && !seen.has(cur)) {
    out.push(cur);
    seen.add(cur);
    cur = bags?.[cur]?.bag ?? null;
  }
  return out;
}

/** The embedded item id from an item uuid ("Actor.a.Item.b" → "b"); null for anything else. */
export function itemIdOf(uuid) {
  const parts = String(uuid ?? "").split(".");
  const i = parts.lastIndexOf("Item");
  return i >= 0 && i === parts.length - 2 && parts[i + 1] ? parts[i + 1] : null;
}

export async function revealItem(sheet, uuid, { localize: L }) {
  const actor = sheet.actor;
  const id = itemIdOf(uuid);
  if (!id || !actor.items.get(id)) { notices.warn(L("BUXA.Sheet.RevealGone")); return false; }
  const bags = readBags(readPlacements(actor._source?.flags?.[MODULE_ID]?.inventory).bags);
  for (const bag of bagChain(bags, id)) {
    (sheet.bxfOpenBags ??= new Set()).add(bag);
    sheet.bxfFoldedBags?.delete(bag);
  }
  sheet.element.querySelector(".bxf-pop")?.bxfClose?.();
  sheet.element.querySelector('nav[data-bxf-tab-group="sheet"] [data-bxf-tab="inventory"]')?.click();
  await sheet.render();
  const el = sheet.element.querySelector(`.bxf-inv__item[data-item-id="${id}"]`);
  if (!el) { notices.info(L("BUXA.Sheet.RevealElsewhere")); return false; }
  el.scrollIntoView({ block: "center", behavior: "smooth" });
  el.classList.remove("is-reveal");
  void el.offsetWidth;
  el.classList.add("is-reveal");
  el.addEventListener("animationend", () => el.classList.remove("is-reveal"), { once: true });
  return true;
}
