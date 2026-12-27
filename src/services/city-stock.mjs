import { MODULE_ID } from "../data/module.mjs";
import { readWallet, walletFlag } from "../core/economy/economy.mjs";
import { hasLive } from "../core/items/live.mjs";
import { readItemRules } from "../core/items/rules.mjs";
import { compartmentsOf } from "../core/storage/storage.mjs";
import { amountOf, splitAmount } from "../core/city/stock.mjs";
import { round, num } from "../core/city/fields.mjs";
import { writeLog } from "../core/city/log.mjs";
import { readCity } from "../core/city/city.mjs";

/**
 * Between a city's plain amounts (core/city/stock) and the real Items and coins of its actor (docs/CITY_PLAN.md).
 * An item's flag `stock` = { store, rest }; the coins are the actor's `wallet`, what is under zero or a fraction is `cityMoney`.
 * deps: { batch(operations) (foundry.documents.modifyBatch), worldItem(uuid) → Promise<item | null>, itemType }
 */
const flags = (d) => d?._source?.flags?.[MODULE_ID] ?? {};

/** Where an item came from: every copy of the same thing answers to one of these. */
export function keysOf(source) {
  const s = source?._stats ?? {};
  return [...new Set([source?.flags?.[MODULE_ID]?.origin, s.compendiumSource, s.duplicateSource, source?.flags?.core?.sourceId].filter((k) => typeof k === "string" && k))];
}
/** An item with a state of its own (upgraded, worn, a full bag, evolving) never melts into a pile. */
export function isOwn(source) {
  const f = source?.flags?.[MODULE_ID] ?? {};
  return hasLive(f) || Boolean(f.bagContents) || Object.keys(f.evolution?.evolutions ?? {}).length > 0 || compartmentsOf(readItemRules(f.item)).length > 0;
}
export const asThing = (source, uuid = "") => ({ kind: "item", uuid: keysOf(source)[0] ?? uuid, name: source.name, img: source.img ?? "", type: source.type });

export const linesOf = (actor) => [...(actor?.items ?? [])].map((i) => {
  const src = i._source;
  const st = src.flags?.[MODULE_ID]?.stock ?? {};
  return { id: i.id, keys: keysOf(src), name: src.name, type: src.type, img: src.img, store: typeof st.store === "string" ? st.store : "", n: amountOf(src.system?.quantity ?? 1, st.rest), own: isOwn(src) };
});
export function moneyOf(actor) {
  const out = { ...readWallet(flags(actor).wallet) };
  for (const [id, n] of Object.entries(flags(actor).cityMoney ?? {})) out[id] = round((out[id] ?? 0) + num(n, -1e9, 1e9, 0));
  return out;
}

export function createCityStock({ batch, worldItem, itemType = "loot" }) {
  /** Item data for a line that has no item yet. A thing deleted from the world still counts, as a plain item. */
  async function dataFor(line) {
    const src = line.data ?? (await worldItem(line.thing?.uuid ?? line.keys[0]).catch(() => null))?.toObject?.() ?? { name: line.name, img: line.img || undefined, type: line.type || itemType };
    const { _id, folder: _f, ownership: _o, sort: _s, ...data } = structuredClone(src);
    const { quantity, rest } = splitAmount(line.n);
    const own = data.flags?.[MODULE_ID] ?? {};
    return { ...data, system: { ...(data.system ?? {}), quantity }, flags: { ...(data.flags ?? {}), [MODULE_ID]: { ...own, ...(own.origin || !line.keys[0] ? {} : { origin: line.keys[0] }), stock: { store: line.store, rest } } } };
  }

  /**
   * Writes a whole new state in one all-or-nothing step. next: { city?, lines?, money? }; entry: a line for the board.
   * → { undo: what takes it back (kept by the caller) }
   */
  async function commit(actor, next, entry = null) {
    const was = new Map(linesOf(actor).map((l) => [l.id, l]));
    const ops = [];
    const before = { flags: structuredClone(Object.fromEntries(["city", "wallet", "cityMoney"].map((k) => [k, flags(actor)[k] ?? null]))), items: [], had: [...was.keys()] };
    if (next.lines) {
      const updates = [];
      const ids = [];
      const data = [];
      for (const l of next.lines) {
        const old = l.id ? was.get(l.id) : null;
        if (old && old.n === l.n && old.store === l.store) continue;
        if (l.id && !old) continue;
        if (!old) { if (l.n !== 0) data.push(await dataFor(l)); continue; }
        before.items.push(actor.items.get(l.id).toObject());
        if (l.n === 0) { ids.push(l.id); continue; }
        const { quantity, rest } = splitAmount(l.n);
        updates.push({ _id: l.id, system: { quantity }, flags: { [MODULE_ID]: { stock: { store: l.store, rest } } } });
      }
      if (updates.length) ops.push({ action: "update", documentName: "Item", parent: actor, updates });
      if (data.length) ops.push({ action: "create", documentName: "Item", parent: actor, data });
      if (ids.length) ops.push({ action: "delete", documentName: "Item", parent: actor, ids });
    }
    const change = {};
    const now = flags(actor);
    if (next.money) {
      const whole = {};
      const rest = {};
      for (const id of new Set([...Object.keys(moneyOf(actor)), ...Object.keys(next.money)])) { const s = splitAmount(next.money[id] ?? 0); whole[id] = s.quantity; rest[id] = s.rest; }
      change.wallet = walletFlag(whole);
      change.cityMoney = rest;
    }
    // The city's own number goes up with every change, so taking something back can tell that nothing came after it.
    change.city = { ...(next.city ?? now.city), rev: (now.city?.rev ?? 0) + 1 };
    if (entry) change.cityLog = { ...writeLog(now.cityLog, entry), rev: (now.cityLog?.rev ?? 0) + 1 };
    ops.unshift({ action: "update", documentName: "Actor", updates: [{ _id: actor.id, flags: { [MODULE_ID]: change } }] });
    await batch(ops);
    // All or nothing: a hook that stopped one part stopped everything, without an error. Say so instead of going on.
    if (flags(actor).city?.rev !== change.city.rev) throw new Error("the city was not saved");
    return { ...before, rev: change.city.rev };
  }

  /** Takes the last commit back, when nothing changed since. */
  async function revert(actor, before, entry) {
    if ((flags(actor).city?.rev ?? 0) !== before.rev) return false;
    const has = new Set([...actor.items].map((i) => i.id));
    const back = before.items.filter((d) => has.has(d._id));
    const gone = before.items.filter((d) => !has.has(d._id));
    const fresh = [...has].filter((id) => !before.had.includes(id));
    const now = flags(actor);
    // Coins that had no number before go back to zero, not to what they are now.
    const zero = (was, is) => ({ ...Object.fromEntries(Object.keys(is ?? {}).map((k) => [k, 0])), ...(was ?? {}) });
    const change = { city: { ...readCity(before.flags.city), rev: before.rev + 1 }, cityLog: { ...writeLog(now.cityLog, entry), rev: (now.cityLog?.rev ?? 0) + 1 },
      wallet: walletFlag(zero(before.flags.wallet?.balances, now.wallet?.balances)), cityMoney: zero(before.flags.cityMoney, now.cityMoney) };
    const ops = [{ action: "update", documentName: "Actor", updates: [{ _id: actor.id, flags: { [MODULE_ID]: change } }] }];
    if (back.length) ops.push({ action: "update", documentName: "Item", parent: actor, updates: back.map((d) => ({ _id: d._id, system: { quantity: d.system?.quantity ?? 0 }, flags: { [MODULE_ID]: { stock: { store: "", rest: 0, ...d.flags?.[MODULE_ID]?.stock } } } })) });
    if (gone.length) ops.push({ action: "create", documentName: "Item", parent: actor, data: gone, keepId: true });
    if (fresh.length) ops.push({ action: "delete", documentName: "Item", parent: actor, ids: fresh });
    await batch(ops);
    return true;
  }
  return { commit, revert };
}
