/**
 * The item's own hover card as HTML, for places that show what an item is without its sheet (owner 2026-12-12: a
 * tree node with no lore shows the item it gives). The sheet classes set the builder once they exist.
 */
let build = null;
/** fn(uuid) → Promise<string | null> */
export const setItemInfo = (fn) => { build = typeof fn === "function" ? fn : null; };
export async function itemInfoHtml(uuid) {
  if (!build || !uuid) return null;
  try { return await build(uuid); } catch (e) { console.warn("Buxa | item info", e); return null; }
}
