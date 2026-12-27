import { centerOf } from "../core/loot/records.mjs";
import { kindOfRegion } from "../core/scene/areas.mjs";
import { readEconomy, readPrice, coinPayment, priceCurrency, groupOf, readWallet, walletFlag, walletDelta, revertDelta, STOCK } from "../core/economy/economy.mjs";

/**
 * Shop zones (board 98): ground items inside a Shop zone are for sale. The price lives on the loot record
 * ({ price, stock }, core/economy). Only the active GM writes (authority channel, like all loot):
 * - "shop.price" (GM): set or clear a record's price and stock.
 * - "shop.buy": the price is taken first (coins broken, change given), then the buyer's item arrives, then the
 *   record goes (stock "one"). Any failure puts back what already happened.
 * Board 100: a currency price is paid from the character's balances and / or coin items (the world's money mode),
 * any currency of the same exchange group counts, change goes back as balance (or items when the world uses items only).
 * deps: { authority, inventory, loot (its internals), getEconomy(), worldItem(uuid) → Item | null, gateway, logger }
 */
export function createShop({ authority, inventory, loot, getEconomy, worldItem, gateway = null, logger }) {
  const { lootOf, writeLoot, requester, reject, F } = loot.internals;

  /** Whether a record stands in a shop zone of its scene. */
  function inShop(scene, rec) {
    if (rec.pinned) return false; // storage fixed to the map is furniture, not goods
    const c = centerOf(rec);
    return [...(scene?.regions ?? [])].some((r) => kindOfRegion(r._source?.flags?.buxaframework) === "shop" && (!rec.level || !r.levels?.size || r.levels.has(rec.level)) && r.testPoint({ x: c.x, y: c.y, elevation: r.elevation?.bottom ?? 0 }));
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

  /** Two normalised prices (readPrice) are the same. */
  const samePrice = (a, b) => Boolean(a && b) && a.mode === b.mode && a.amount === b.amount && a.coin === b.coin && a.uuid === b.uuid;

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

  /**
   * How this actor would pay (nothing is written). price: { amount, mode, coin | uuid }, or a button shop's cost with
   * `base` (the coin group's smallest unit). exact: no coin is broken and no change is given.
   * → { ok, list, plan, balances, useNumbers } (an item price: { ok }) | { ok: false, reason }
   */
  function payable(actor, price, { exact = false } = {}) {
    if (price.mode === "item") return count(copiesOf(actor, price.uuid)) < price.amount ? { ok: false, reason: "cannot-afford" } : { ok: true };
    const econ = readEconomy(getEconomy());
    const cur = priceCurrency(econ, price);
    if (!cur) return { ok: false, reason: "no-currency" };
    const { list, values } = groupOf(econ, cur.id);
    const useNumbers = econ.mode !== "items";
    const useItems = econ.mode !== "numbers";
    const balances = { ...readWallet(actor._source?.flags?.buxaframework?.wallet) };
    const items = list.map((c) => (useItems && c.item ? count(copiesOf(actor, c.item)) : 0));
    // Coin items count at their worth (quantity × rate), the same as Convert.
    const plan = coinPayment({ list, values, balances, items, price: price.base ?? price.amount * values[list.indexOf(cur)], useNumbers, useItems });
    if (!plan.ok) return { ok: false, reason: plan.reason };
    if (exact && [...plan.giveBalance, ...plan.giveItems].some((n) => n > 0)) return { ok: false, reason: "exact-only" };
    return { ok: true, list, plan, balances, useNumbers };
  }

  /** What leaves and what comes back, to show before buying. → { ok, pays: [{ id, name, n }], back: [...] } | { ok: false, reason } */
  function quote(actor, price, opts) {
    const p = payable(actor, price, opts);
    if (!p.ok || !p.plan) return p.ok ? { ok: true, pays: [], back: [] } : p;
    const coins = (nums, more) => p.list.map((c, i) => ({ id: c.id, name: c.name, n: nums[i] + more[i] * Math.max(1, c.rate ?? 1) })).filter((c) => c.n > 0).reverse();
    return { ok: true, pays: coins(p.plan.fromBalance, p.plan.takeItems), back: coins(p.plan.giveBalance, p.plan.giveItems) };
  }

  /** Pays a price. → undo() (gives everything back). */
  async function pay(actor, price, opts) {
    const how = payable(actor, price, opts);
    if (!how.ok) reject(how.reason);
    if (price.mode === "item") return takeN(actor, price.uuid, price.amount);
    const { list, plan, balances, useNumbers } = how;
    const undos = [];
    const before = { ...balances };
    try {
      // Balances first, then coin items; change goes back as balance (items when the world uses coin items only).
      for (const [i, n] of plan.fromBalance.entries()) if (n) balances[list[i].id] -= n;
      for (const [i, n] of plan.takeItems.entries()) if (n > 0) undos.push(await takeN(actor, list[i].item, n));
      for (const [i, n] of plan.giveBalance.entries()) if (n > 0) balances[list[i].id] = (balances[list[i].id] ?? 0) + n;
      for (const [i, n] of plan.giveItems.entries()) if (n > 0) undos.push(await giveN(actor, list[i].item, n));
      if (useNumbers) {
        // Written and refunded as a change against the wallet as it is then, not as the whole earlier balance, so a
        // wallet change made elsewhere meanwhile (Convert, Exchange, a GM edit) is never overwritten.
        const delta = walletDelta(before, balances);
        const spend = Object.fromEntries(Object.entries(delta).map(([id, d]) => [id, -d]));
        const now = readWallet(actor._source?.flags?.buxaframework?.wallet);
        if (Object.entries(delta).some(([id, d]) => (now[id] ?? 0) + d < 0)) reject("cannot-afford");
        await writeWallet(actor, revertDelta(now, spend));
        undos.push(() => writeWallet(actor, revertDelta(readWallet(actor._source?.flags?.buxaframework?.wallet), delta)));
      }
    } catch (err) {
      for (const u of undos.reverse()) await u().catch((e) => logger.error("shop payment rollback failed", e));
      throw err;
    }
    // One refund that fails is logged; the other coins still go back.
    return async () => { for (const u of undos.reverse()) { try { await u(); } catch (e) { logger.error("shop refund step failed", e); } } };
  }

  // The gateway reports a failed write as { ok: false } (it never throws): turn that into a throw so pay() rolls back.
  async function writeWallet(actor, balances) {
    const res = await (gateway ? gateway.update(actor, { "flags.buxaframework.wallet": walletFlag(balances) }, { context: { action: "wallet" } }) : actor.update({ "flags.buxaframework.wallet": walletFlag(balances) }));
    if (res?.ok === false) reject(res.reason ?? "failed");
    // A preUpdate hook that cancelled the write saved nothing: the sale must not go through unpaid.
    if (res?.cancelled) reject("write-failed");
    return res;
  }

  /** payload: { sceneId, recordId, actorUuid, price } (price: the record's price as the buyer saw it). */
  async function handleBuy({ payload, senderId }) {
    const scene = F.scene(payload.sceneId) ?? reject("no-scene");
    const { user, actor } = await requester(payload, senderId, scene);
    const record = lootOf(scene).items[payload.recordId] ?? reject("gone");
    if (!inShop(scene, record) || (record.invisible && !user.isGM)) reject("not-for-sale");
    const price = readPrice(record.price) ?? reject("no-price");
    // The buyer pays only the price they saw: a GM change since then (any stock) refuses the sale.
    if (!samePrice(readPrice(payload.price), price)) reject("price-changed");
    const stock = STOCK.includes(record.stock) ? record.stock : "one";
    // Paid before delivery: an item price must never be paid with the item being bought (a copy of the price item).
    const refund = await pay(actor, price);
    let got = null;
    try {
      got = await inventory.receive(actor, { ...record.data, system: { ...record.data.system, quantity: record.quantity } }, { join: false });
      if (!got.ok) reject(got.reason);
      if (stock === "one") {
        await writeLoot(scene, (l) => {
          const items = { ...l.items };
          if (!items[record.id] || (items[record.id].rev ?? 0) !== (record.rev ?? 0)) reject("changed");
          delete items[record.id];
          return { ...l, items };
        }, "shop-buy");
      }
    } catch (err) {
      if (got?.ok) await got.undo?.().catch((e) => logger.error("shop item rollback failed", e));
      await refund().catch((e) => logger.error("shop refund failed", e));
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
  // the same balance: paid once, delivered twice.
  let sales = Promise.resolve();
  const inLine = (task) => {
    const run = sales.then(task);
    sales = run.catch(() => {});
    return run;
  };
  const oneAtATime = (req) => inLine(() => handleBuy(req));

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

  return { register, inShop, buy: (p) => ask("shop.buy", p), setPrice: (p) => ask("shop.price", p), quote, pay, inLine, ask, holds: (actor, uuid) => count(copiesOf(actor, uuid)), handlers: { handleBuy, handlePrice } };
}
