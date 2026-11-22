import { notices } from "../base/notices.mjs";

/**
 * No copies between characters (owner 2026-11-22: "no dupes"). An item dragged from one actor onto another actor's
 * sheet that is not a Buxa sheet (dnd5e's character, vehicle or group sheets) would be created there by dnd5e; with
 * its default "copy" behaviour the original stays, so a player could duplicate anything they own.
 * For players the drop becomes a Buxa give instead: the item moves through the GM (checked, one at a time, rolled
 * back on failure), exactly as between Buxa sheets. The GM keeps dnd5e's own behaviour (copying is theirs to do).
 * Hook: dropActorSheetData(actor, sheet, data) → false cancels (client/applications/sheets/actor-sheet.mjs:260, V14).
 */
export function installDropGuard({ env, transfers }) {
  const L = (k) => env.game.i18n.localize(k);
  env.Hooks.on("dropActorSheetData", (actor, sheet, data) => {
    if (env.game.user?.isGM === true || data?.type !== "Item" || typeof data.uuid !== "string") return undefined;
    // Buxa's own sheets move items themselves (inventory-tab dropNative).
    if (sheet?.options?.classes?.includes?.("bxf") || sheet?.element?.classList?.contains?.("bxf")) return undefined;
    let item;
    try { item = env.foundry.utils.fromUuidSync(data.uuid); } catch { item = null; }
    const from = item?.parent;
    if (from?.documentName !== "Actor" || from === actor || !actor?.isOwner) return undefined;
    transfers.give({ itemUuid: item.uuid, targetUuid: actor.uuid })
      .then((res) => { if (!res.ok) notices.warn(L(`BUXA.Inv.Why.${res.reason}`) || res.reason); })
      .catch((error) => console.error("Buxa | give failed", error));
    return false;
  });
}
