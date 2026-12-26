import { unmaskData } from "../core/items/live.mjs";
import { AuthorityRejection } from "./authority.mjs";
import { notWorn } from "../core/equipment/equip-mark.mjs";

/**
 * Moves between places (spec inventory R51-R52, scene-items R14, R34-R35; design m4/Moves.dc.html).
 * - give: actor → actor. The receiver gets the item first; only then does it leave the giver; a failure
 *   removes it from the receiver again. Runs on the active GM (players cannot write other actors).
 * - toWorld: actor → Items sidebar. A world item is created first, then the actor's copy is removed;
 *   a failure deletes the new world item.
 * - fromWorld: Items sidebar → actor is a copy (decision D1): handled by inventory.receive.
 *
 * deps: { authority, inventory, foundry: { doc(uuid), user(id), createWorldItem(data, folderId), deleteWorldItem(item), canCreateItems(user) }, logger }
 */
export function createTransfers({ authority, inventory, foundry: F, logger }) {
  const reject = (why) => { throw new AuthorityRejection(why); };

  async function handleGive({ payload, senderId }) {
    const user = F.user(senderId) ?? reject("not-allowed");
    const item = await F.doc(payload.itemUuid);
    const source = item?.parent;
    const target = await F.doc(payload.targetUuid);
    if (!item || !source || !target) reject("missing");
    // Only to a world actor (an item, journal or compendium actor cannot receive; checked before anything moves).
    if (target.documentName !== "Actor" || target.pack) reject("missing");
    if (source === target) reject("same-actor");
    if (!source.testUserPermission(user, "OWNER")) reject("not-allowed");
    const have = item._source.system?.quantity ?? 1;
    const quantity = payload.quantity ?? have;
    if (!(Number.isSafeInteger(quantity) && quantity >= 1 && quantity <= have)) reject("bad-amount");
    // Out of the giver first (a bag packs its contents), then into the receiver; a failed receive puts it back.
    const out = await inventory.takeOut(source, item.id, quantity);
    if (!out.ok) reject(out.reason);
    let got;
    try { got = await inventory.receive(target, { ...out.data, system: { ...out.data.system, quantity } }, { prefer: payload.prefer ?? null }); } catch (error) { logger.error("give: receive failed", error); got = { ok: false, reason: "write-failed" }; }
    if (!got.ok) {
      await out.restore?.().catch((e) => logger.error("give rollback failed", e));
      reject(got.reason);
    }
    return { name: item.name, quantity, to: target.name };
  }

  // One give at a time per giver: a double click must not read the same stack twice (duplicated items).
  const queues = new Map();
  function queued(key, task) {
    const run = (queues.get(key) ?? Promise.resolve()).then(task, task);
    const tail = run.catch(() => {});
    queues.set(key, tail);
    tail.then(() => { if (queues.get(key) === tail) queues.delete(key); });
    return run;
  }

  function register() {
    authority.register("items.give", async (req) => {
      const item = await F.doc(req.payload?.itemUuid);
      return queued(item?.parent?.uuid ?? "none", () => handleGive(req));
    });
  }

  async function give({ itemUuid, targetUuid, quantity, prefer }) {
    const res = await authority.request("items.give", { itemUuid, targetUuid, quantity, prefer });
    return res.ok ? { ok: true, ...res.result } : { ok: false, reason: res.error === "rejected" ? res.message : res.error };
  }

  /** Actor item → world item in the sidebar (optionally a folder). Needs item-create permission (R35, R51). */
  async function toWorld({ actor, itemId, quantity, folderId = null, user }) {
    if (!F.canCreateItems(user)) return { ok: false, reason: "not-allowed" };
    // A shared (party) actor is changed only through the GM's queue: taking from it here could race another player.
    if (!user?.isGM && inventory.isShared?.(actor)) return { ok: false, reason: "not-allowed" };
    const item = actor.items.get(itemId);
    if (!item) return { ok: false, reason: "missing" };
    const have = item._source.system?.quantity ?? 1;
    const q = quantity ?? have;
    if (!(Number.isSafeInteger(q) && q >= 1 && q <= have)) return { ok: false, reason: "bad-amount" };
    const out = await inventory.takeOut(actor, itemId, q);
    if (!out.ok) return { ok: false, reason: out.reason };
    const data = notWorn(unmaskData(out.data), { quantity: q });
    delete data._id;
    // A world item is the template copies are made from: one character's evolution progress must not start every
    // future copy part-way (each owned copy keeps its own progress, board 70).
    const mod = data.flags?.buxaframework;
    if (mod?.evolution) data.flags = { ...data.flags, buxaframework: Object.fromEntries(Object.entries(mod).filter(([k]) => k !== "evolution")) };
    try {
      // A creation a hook cancels resolves with no document: the item must not vanish.
      if (!(await F.createWorldItem(data, folderId))) throw new Error("world item not created");
    } catch (err) {
      logger.warn("could not create the world item", err);
      await out.restore?.().catch((e) => logger.error("toWorld rollback failed", e));
      return { ok: false, reason: "write-failed" };
    }
    return { ok: true, name: item.name, quantity: q };
  }

  return { register, give, toWorld, handlers: { handleGive } };
}
