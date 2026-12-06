import { MODULE_ID } from "../data/module.mjs";

/**
 * Use up one of an item (quantity − 1, or delete the last one). → async giveBack() that restores it.
 * Throws when the item could not be used up.
 */
export async function useUpItem(actor, item) {
  const q = Number(item._source.system?.quantity ?? 1);
  const before = item.toObject();
  if (q > 1) { const u = await item.update({ "system.quantity": q - 1 }); if (!u) throw new Error("not updated"); }
  else await item.delete({ buxa: { via: "tree-point" } });
  return async () => {
    try {
      if (q > 1) await item.update({ "system.quantity": q });
      else await actor.createEmbeddedDocuments("Item", [before], { keepId: true });
    } catch (error) { console.error("Buxa | tree item could not be given back", error); }
  };
}

/**
 * GM side of a player's tree-point item (shared trees): the GM checks the item is on that character and that the tree
 * takes it, uses it up itself, then gives the point (the item comes back if the point fails). A repeated request
 * without the item gives nothing. payload: { treeId, itemId, itemUuid }.
 */
export async function gmItemPoint(trees, actor, { treeId, itemId, itemUuid } = {}) {
  const item = actor?.items?.get?.(itemId);
  if (!item) return { ok: false, reason: "missing" };
  const source = item._source.flags?.[MODULE_ID]?.origin ?? item._source._stats?.compendiumSource ?? null;
  if (![item.uuid, source].filter(Boolean).includes(itemUuid)) return { ok: false, reason: "not-accepted" };
  if (!trees.treesForItem(actor, item.uuid, source).some((t) => t.id === treeId)) return { ok: false, reason: "not-accepted" };
  let giveBack;
  try { giveBack = await useUpItem(actor, item); } catch (error) {
    console.error("Buxa | tree item could not be used up", error);
    return { ok: false, reason: "failed" };
  }
  let r;
  try { r = await trees.itemPoint(treeId, actor, itemUuid); } catch (error) { console.error("Buxa | tree point failed", error); r = { ok: false, reason: "failed" }; }
  if (r?.ok === false) await giveBack();
  return r;
}
