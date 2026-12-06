import { centerOf } from "../core/loot/records.mjs";
import { kindOfRegion } from "../core/scene/areas.mjs";
import { readEconomy, readPrice, payPlan, priceCurrency, groupOf, readWallet, walletFlag, STOCK } from "../core/economy/economy.mjs";

/**
 * Shop zones (board 98): ground items inside a Shop zone are for sale. The price lives on the loot record
 * ({ price, stock }, core/economy). Only the active GM writes (authority channel, like all loot):
 * - "shop.price" (GM): set or clear a record's price and stock.
 * - "shop.buy": the buyer's item arrives first, then the price is taken (coins broken, change given), then the
 *   record goes (stock "one"). Any failure puts back what already happened.
 * Board 100: a currency price is paid from the character's balances and / or coin items (the world's money mode),
 * any currency of the same exchange group counts, change goes back as balance (or items when the world uses items only).
 * deps: { authority, inventory, loot (its internals), getEconomy(), worldItem(uuid) → Item | null, gateway, logger }
 */
export function createShop({ authority, inventory, loot, getEconomy, worldItem, gateway = null, logger }) {
  const { lootOf, writeLoot, requester, reject, F } = loot.internals;

  /** Whether a record stands in a shop zone of its scene. */
  function inShop(scene, rec) {
    const c = centerOf(rec);
    return [...(scene?.regions ?? [])].some((r) => kindOfRegion(r._source?.flags?.buxaframework) === "shop" && r.testPoint({ x: c.x, y: c.y, elevation: r.elevation?.bottom ?? 0 }));
  }

  /** Items of an actor that are this world item (copied from it, or the same name and type). */
  function copiesOf(actor, uuid) {
    const src = worldItem(uuid);
    const id = uuid.split(".").pop();
    return inventory.itemsOf(actor).filter((m) => {
      const d = actor.items.get(m.id);
      const s = d?._stats ?? d?._source?._stats ?? {};
      const from = [s.compendiumSource, s.duplicateSource, d?._source?.flags?.buxaframework?.origin, d?._source?.flags?.core?.sourceId].filter(Boolean);
      if (from.some((f) => f === uuid || f.endsWith(`.${id}`))) return true;
      return Boolean(src) && d?.name === src.name && d?.type === src.type;
    });
  }

  const count = (list) => list.reduce((s, m) => s + (m.quantity ?? 1), 0);

  /** Take n of a world item from the actor, from its stacks in order. → undo() */
  async function takeN(actor, uuid, n) {
    const taken = [];
    let left = n;
    for (const m of copiesOf(actor, uuid)) {
      if (left <= 0) break;
      const k = Math.min(left, m.quantity ?? 1);
      const out = await inventory.takeOut(actor, m.id, k);
      if (!out.ok) { for (const t of taken) await t.restore?.(); reject(out.reason); }
      taken.push(out);
      left -= k;
    }
    if (left > 0) { for (const t of taken) await t.restore?.(); reject("cannot-afford"); }
    return async () => { for (const t of taken) await t.restore?.(); };
  }

  async function giveN(actor, uuid, n) {
    const src = worldItem(uuid);
    if (!src || n <= 0) return async () => {};
    const data = src.toObject();
    data.system = { ...(data.system ?? {}), quantity: n };
    data._stats = { ...(data._stats ?? {}), duplicateSource: uuid };
    const got = await inventory.receive(actor, data);
    if (!got.ok) reject(got.reason);
    return got.undo;
  }

  /** Pays a price. → undo() (gives everything back). */
  async function pay(actor, price) {
    if (price.mode === "item") {
      if (count(copiesOf(actor, price.uuid)) < price.amount) reject("cannot-afford");
      return takeN(actor, price.uuid, price.amount);
    }
    const econ = readEconomy(getEconomy());
    const cur = priceCurrency(econ, price) ?? reject("no-currency");
    const { list, values } = groupOf(econ, cur.id);
    const useNumbers = econ.mode !== "items";
    const useItems = econ.mode !== "numbers";
    const balances = { ...readWallet(actor._source?.flags?.buxaframework?.wallet) };
    const items = list.map((c) => (useItems && c.item ? count(copiesOf(actor, c.item)) : 0));
    const wallet = list.map((c, i) => (useNumbers ? balances[c.id] ?? 0 : 0) + items[i]);
    const plan = payPlan(wallet, values, price.amount * values[list.indexOf(cur)]);
    if (!plan.ok) reject("cannot-afford");
    const undos = [];
    const before = { ...balances };
    try {
      // Balances first, then coin items; change goes back as balance (items when the world uses coin items only).
      for (const [i, n] of plan.take.entries()) {
        const fromBalance = useNumbers ? Math.min(n, balances[list[i].id] ?? 0) : 0;
        if (fromBalance) balances[list[i].id] -= fromBalance;
        if (n - fromBalance > 0) undos.push(await takeN(actor, list[i].item, n - fromBalance));
      }
      for (const [i, n] of plan.give.entries()) {
        if (n <= 0) continue;
        if (useNumbers || !list[i].item) balances[list[i].id] = (balances[list[i].id] ?? 0) + n;
        else undos.push(await giveN(actor, list[i].item, n));
      }
      if (useNumbers) {
        await writeWallet(actor, balances);
        undos.push(() => writeWallet(actor, before));
      }
    } catch (err) {
      for (const u of undos.reverse()) await u().catch((e) => logger.error("shop payment rollback failed", e));
      throw err;
    }
    return async () => { for (const u of undos.reverse()) await u(); };
  }

  // The gateway reports a failed write as { ok: false } (it never throws): turn that into a throw so pay() rolls back.
  async function writeWallet(actor, balances) {
    const res = await (gateway ? gateway.update(actor, { "flags.buxaframework.wallet": walletFlag(balances) }, { context: { action: "wallet" } }) : actor.update({ "flags.buxaframework.wallet": walletFlag(balances) }));
    if (res?.ok === false) reject(res.reason ?? "failed");
    return res;
  }

  async function handleBuy({ payload, senderId }) {
    const scene = F.scene(payload.sceneId) ?? reject("no-scene");
    const { actor } = await requester(payload, senderId, scene);
    const record = lootOf(scene).items[payload.recordId] ?? reject("gone");
    if (!inShop(scene, record)) reject("not-for-sale");
    const price = readPrice(record.price) ?? reject("no-price");
    const stock = STOCK.includes(record.stock) ? record.stock : "one";
    const got = await inventory.receive(actor, { ...record.data, system: { ...record.data.system, quantity: record.quantity } }, { join: false });
    if (!got.ok) reject(got.reason);
    let refund = null;
    try {
      refund = await pay(actor, price);
      if (stock === "one") {
        await writeLoot(scene, (l) => {
          const items = { ...l.items };
          if (!items[record.id] || (items[record.id].rev ?? 0) !== (record.rev ?? 0)) reject("changed");
          delete items[record.id];
          return { ...l, items };
        }, "shop-buy");
      }
    } catch (err) {
      await refund?.().catch((e) => logger.error("shop refund failed", e));
      await got.undo?.().catch((e) => logger.error("shop item rollback failed", e));
      throw err;
    }
    await got.join?.();
    return { name: record.name, quantity: record.quantity, actorName: actor.name };
  }

  async function handlePrice({ payload, senderId }) {
    if (!F.user(senderId)?.isGM) reject("not-allowed");
    const scene = F.scene(payload.sceneId) ?? reject("no-scene");
    const price = payload.price === null ? null : readPrice(payload.price) ?? reject("bad-price");
    const stock = STOCK.includes(payload.stock) ? payload.stock : "one";
    await writeLoot(scene, (l) => {
      const rec = l.items[payload.recordId] ?? reject("gone");
      return { ...l, items: { ...l.items, [rec.id]: { ...rec, price, stock, rev: (rec.rev ?? 0) + 1 } } };
    }, "shop-price");
    return { ok: true };
  }

  // One sale at a time: the wallet is read, then written whole, so two buys at once (a double click) would both read
  // the same balance: paid once, delivered twice (and a refund would write back the old balance).
  let sales = Promise.resolve();
  const oneAtATime = (req) => {
    const run = sales.then(() => handleBuy(req));
    sales = run.catch(() => {});
    return run;
  };

  function register() {
    loot.setSaleCheck?.((scene, rec) => inShop(scene, rec));
    authority.register("shop.buy", oneAtATime);
    authority.register("shop.price", handlePrice);
  }

  async function ask(op, payload) {
    const res = await authority.request(op, payload);
    if (res.ok) return { ok: true, ...res.result };
    return { ok: false, reason: res.error === "rejected" ? res.message : res.error };
  }

  return { register, inShop, buy: (p) => ask("shop.buy", p), setPrice: (p) => ask("shop.price", p), handlers: { handleBuy, handlePrice } };
}
