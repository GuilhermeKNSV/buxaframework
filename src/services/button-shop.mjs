import { MODULE_ID } from "../data/module.mjs";
import { readEconomy } from "../core/economy/economy.mjs";
import { SHOP_VERSION, SHOP_LIMITS, shopOf, shopEdit, sell, entryCost, sameCost, timesCost } from "../core/economy/button-shop.mjs";
import { readSceneButtons, buttonGap } from "../core/scene/buttons.mjs";
import { planJoin } from "../core/inventory/plans.mjs";
import { readItemRules } from "../core/items/rules.mjs";

/**
 * Shop map buttons (owner 2026-12-22): the shop is on the button, no NPC. The scene flag `shops` (core/economy/
 * button-shop) is written only by the active GM, one request at a time in the same line as shop zone sales, so two
 * players can never both buy the last piece:
 * - "shop.edit" (GM): one change to a button's shop.
 * - "shop.take": checks the button, its reach, the price the buyer saw and the stock; the price is taken, the items
 *   arrive, the stock goes down. Anything that fails puts back what already happened. An inventory without room
 *   refuses the sale: nothing is dropped on the ground.
 * deps: { authority, gateway, inventory, loot (its internals), shop (createShop: pay, inLine, ask), getEconomy(), getRules(), logger }
 */
export function createButtonShop({ authority, gateway, inventory, loot, shop, getEconomy, getRules, logger }) {
  const { requester, tokenCenter, reject, F } = loot.internals;
  const flagOf = (scene) => scene?._source?.flags?.[MODULE_ID]?.shops;
  const read = (scene, buttonId) => shopOf(flagOf(scene), buttonId);
  const buttonOf = (scene, id) => readSceneButtons(scene?._source?.flags?.[MODULE_ID]?.buttons).find((b) => b.id === id && b.does === "shop") ?? null;

  /** change(shop) → the next shop (null: the shop goes, with its button) | throws a refusal. */
  async function write(scene, buttonId, change, action) {
    let refused = null;
    const res = await gateway.updateFlag(scene, "shops", (cur) => {
      const { [buttonId]: _was, ...others } = cur?.byButton ?? {};
      try { const next = change(shopOf(cur, buttonId)); return { ...(cur ?? {}), schemaVersion: SHOP_VERSION, byButton: next ? { ...others, [buttonId]: next } : others }; } catch (err) { refused = err; throw err; }
    }, { context: { action } });
    if (refused) throw refused;
    if (!res.ok || res.cancelled) reject("write-failed");
  }

  async function handleEdit({ payload, senderId }) {
    if (!F.user(senderId)?.isGM) reject("not-allowed");
    const scene = F.scene(payload.sceneId) ?? reject("no-scene");
    if (!buttonOf(scene, payload.buttonId)) reject("gone");
    await write(scene, payload.buttonId, (s) => (payload.op?.kind === "drop" ? null : shopEdit(s, payload.op)), "shop-edit");
    return { ok: true };
  }

  /** The bought pieces, split into stacks the item allows. Each one must find room. → { undo(), join() } */
  async function deliver(actor, source, n) {
    const rules = readItemRules(source._source?.flags?.[MODULE_ID]?.item);
    const max = rules?.stack?.key ? Math.max(1, rules.stack.max ?? 99) : 1;
    const got = [];
    const undo = async () => { for (const g of got.reverse()) await g.undo?.().catch((e) => logger.error("shop item rollback failed", e)); };
    try {
      for (let left = n; left > 0;) {
        const q = Math.min(max, left);
        left -= q;
        const data = source.toObject();
        data.system = { ...(data.system ?? {}), quantity: q };
        data.flags = { ...(data.flags ?? {}), [MODULE_ID]: { ...(data.flags?.[MODULE_ID] ?? {}), origin: source.uuid } };
        const g = await inventory.receive(actor, data, { join: false });
        if (!g.ok) reject(g.reason);
        got.push(g);
        // No free place: fine only when it all goes onto stacks already there.
        if (g.overflow && planJoin(inventory.itemsOf(actor), g.id).reduce((s, m) => s + m.amount, 0) < q) reject("inventory-full");
      }
    } catch (err) { await undo(); throw err; }
    return { undo, join: async () => { for (const g of got) await g.join?.(); } };
  }

  /** payload: { sceneId, buttonId, entryId, actorUuid, quantity, cost (one piece, as the buyer saw it) } */
  async function handleTake({ payload, senderId }) {
    const scene = F.scene(payload.sceneId) ?? reject("no-scene");
    const { user, actor, token } = await requester(payload, senderId, scene);
    const b = buttonOf(scene, payload.buttonId) ?? reject("gone");
    if (!user.isGM) {
      if (b.use === "gm") reject("not-allowed");
      const grid = F.grid(scene);
      if ((buttonGap(b, tokenCenter(token, grid), grid.size) / grid.size) * grid.distance > (b.reach ?? getRules().lootDistance)) reject("too-far");
    }
    const now = read(scene, b.id);
    const entry = now.items.find((e) => e.id === payload.entryId);
    if (!entry || (entry.hidden && !user.isGM)) reject("gone");
    const n = payload.quantity;
    const can = sell(now, entry.id, n);
    if (!can.ok) reject(can.reason);
    const { cost } = entryCost(readEconomy(getEconomy()), now, entry, actor.id);
    if (!cost) reject("no-price");
    if (!sameCost(cost, payload.cost)) reject("price-changed");
    const source = await F.actor(entry.uuid) ?? reject("item-gone");
    const total = timesCost(cost, n);
    // Paid before delivery: the bought item must never pay for itself, and coins that leave can make the room.
    const refund = (total.base ?? total.amount) > 0 ? await shop.pay(actor, total, { exact: !now.auto }) : async () => {};
    let got = null;
    try {
      got = await deliver(actor, source, n);
      await write(scene, b.id, (s) => { const r = sell(s, entry.id, n); return r.ok ? r.shop : reject(r.reason); }, "shop-take");
    } catch (err) {
      await got?.undo();
      await refund().catch((e) => logger.error("shop refund failed", e));
      throw err;
    }
    await got.join();
    return { name: source.name, quantity: n, actorName: actor.name };
  }

  function register() {
    authority.register("shop.edit", (req) => shop.inLine(() => handleEdit(req)));
    authority.register("shop.take", (req) => shop.inLine(() => handleTake(req)));
  }
  return { register, read, buttonOf, edit: (p) => shop.ask("shop.edit", p), take: (p) => shop.ask("shop.take", p), quote: shop.quote, deliver, holds: shop.holds, limit: SHOP_LIMITS.buy, handlers: { handleEdit, handleTake } };
}
