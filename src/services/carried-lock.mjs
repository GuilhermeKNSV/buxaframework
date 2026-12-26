import { readBags } from "../core/storage/storage.mjs";
import { readPlacements } from "../core/inventory/board.mjs";

/**
 * The lock of a bag somebody carries (owner 2026-12-22): it holds in the character's inventory and in the party's, not
 * only on the ground. Unlocking asks the GM (bag-access unlock), which finds the key and runs its rule. A key needed
 * every time opens the bag until it is closed or the page reloads; "once" stays on the item.
 *
 * deps: { inventory, unlock(payload) → { ok, once?, reason? }, isGM(), myActor() }
 */
export function createCarriedLock({ inventory, unlock, isGM, myActor = () => null }) {
  const openNow = new Set();
  const key = (actor, id) => `${actor.uuid}|${id}`;

  /** Is this bag shut for the person at this computer? */
  function shut(actor, bagId) {
    if (isGM() || openNow.has(key(actor, bagId))) return false;
    const doc = actor.items?.get(bagId);
    return Boolean(doc) && inventory.modelOf(doc).keyed === true;
  }
  /** Is the item inside a shut bag (at any depth)? */
  function inside(actor, itemId) {
    const bags = readBags(readPlacements(inventory.flagOf(actor)).bags);
    for (let id = bags[itemId]?.bag, n = 0; id && n < 20; id = bags[id]?.bag, n++) if (shut(actor, id)) return true;
    return false;
  }
  async function open(actor, bagId) {
    const res = await unlock({ actorUuid: actor.uuid, bagId, keyActorUuid: myActor()?.uuid ?? null });
    if (res.ok && !res.once) openNow.add(key(actor, bagId));
    return res;
  }
  return { shut, inside, open, close: (actor, bagId) => openNow.delete(key(actor, bagId)) };
}
