import { isPlainObject } from "../deep.mjs";
import { readPrice, priceCurrency, groupOf } from "./economy.mjs";

/**
 * The shop behind a Shop map button (owner 2026-12-22, board 123 A). Pure.
 * Scene flag `shops` = { schemaVersion: 1, byButton: { [buttonId]: shop } }
 * shop = { auto, items: [entry], changes: [change] }
 * - auto: "Break big coins and give change". Off: only the exact price is taken.
 * - entry = { id, uuid, name, img, rarity, price | null, stock (null = endless), locked, hidden }. name / img / rarity
 *   are a copy for when the item is gone. Locked and sold out (stock 0) are different: restocking never unlocks.
 * - change (a discount or another price) = { id, item (entry id | "*" the whole shop), who ("all" | actor id), mode
 *   ("price" | "percent"), price, percent, until ("forever" | "close"), add }.
 *   One change applies: a player's own before everyone's, the item's before the whole shop's, then the newest. The
 *   ones marked `add` stack on top of it.
 * A cost (what one piece costs somebody) = { mode: "economy", coin, base } (base: the coin group's smallest unit) |
 *   { mode: "item", uuid, amount } | null (no price yet).
 */
export const SHOP_VERSION = 1;
export const SHOP_LIMITS = Object.freeze({ items: 200, changes: 100, stock: 9999, buy: 99 });
export const CHANGE_UNTIL = Object.freeze(["forever", "close"]);
const ID = /^[A-Za-z0-9]{1,32}$/;
const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const stockOf = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : clamp(Math.floor(Number(v)), 0, SHOP_LIMITS.stock));

function readEntry(e) {
  if (!isPlainObject(e) || !ID.test(e.id ?? "") || typeof e.uuid !== "string" || !e.uuid) return null;
  return { id: e.id, uuid: e.uuid.slice(0, 300), name: str(e.name, 200) || "?", img: str(e.img, 500), rarity: /^[a-z]{1,20}$/.test(e.rarity ?? "") ? e.rarity : "common",
    price: readPrice(e.price), stock: stockOf(e.stock), locked: e.locked === true, hidden: e.hidden === true };
}
function readChange(c) {
  if (!isPlainObject(c) || !ID.test(c.id ?? "")) return null;
  const item = c.item === "*" || ID.test(c.item ?? "") ? c.item : null;
  const who = c.who === "all" || ID.test(c.who ?? "") ? c.who : null;
  if (!item || !who) return null;
  const base = { id: c.id, item, who, until: c.until === "close" ? "close" : "forever", add: c.add === true };
  if (c.mode === "percent") return Number.isFinite(c.percent) && c.percent >= 1 ? { ...base, mode: "percent", percent: clamp(Math.round(c.percent), 1, 100) } : null;
  const price = readPrice(c.price);
  return price ? { ...base, mode: "price", price } : null;
}
const unique = (list) => { const seen = new Set(); return list.filter((x) => x && !seen.has(x.id) && seen.add(x.id)); };

export function readButtonShop(raw) {
  const s = isPlainObject(raw) ? raw : {};
  const items = unique((Array.isArray(s.items) ? s.items : []).map(readEntry)).slice(0, SHOP_LIMITS.items);
  const ids = new Set(items.map((e) => e.id));
  const changes = unique((Array.isArray(s.changes) ? s.changes : []).map(readChange)).filter((c) => c.item === "*" || ids.has(c.item)).slice(-SHOP_LIMITS.changes);
  return { auto: s.auto !== false, items, changes };
}
export const shopOf = (flag, buttonId) => readButtonShop(isPlainObject(flag) && flag.schemaVersion === SHOP_VERSION ? flag.byButton?.[buttonId] : null);

/**
 * One GM edit. op: { kind, ... } → the next shop. New ids come with the op (the caller makes them).
 * add { items: [entry] } | remove { id } | set { id, patch: { price, stock, locked, hidden } } | duplicate { id, newId } |
 * move { id, to } | auto { value } | change { change } (replaces the same item + who, unless either adds) | unchange { id }
 */
export function shopEdit(shop, op) {
  const items = shop.items;
  const on = (fn) => readButtonShop({ ...shop, items: items.map((e) => (e.id === op.id ? fn(e) : e)) });
  switch (op?.kind) {
    case "add": return readButtonShop({ ...shop, items: [...items, ...(Array.isArray(op.items) ? op.items : [])] });
    case "remove": return readButtonShop({ ...shop, items: items.filter((e) => e.id !== op.id) });
    case "set": {
      const patch = Object.fromEntries(Object.entries(isPlainObject(op.patch) ? op.patch : {}).filter(([k]) => ["price", "stock", "locked", "hidden"].includes(k)));
      return on((e) => ({ ...e, ...patch }));
    }
    case "duplicate": {
      const i = items.findIndex((e) => e.id === op.id);
      return i < 0 ? shop : readButtonShop({ ...shop, items: items.toSpliced(i + 1, 0, { ...items[i], id: op.newId }) });
    }
    case "move": {
      const i = items.findIndex((e) => e.id === op.id);
      if (i < 0) return shop;
      const next = [...items];
      next.splice(clamp(Math.floor(Number(op.to) || 0), 0, items.length - 1), 0, next.splice(i, 1)[0]);
      return readButtonShop({ ...shop, items: next });
    }
    case "auto": return { ...shop, auto: op.value === true };
    case "change": {
      const c = readChange(op.change);
      if (!c) return shop;
      const same = (x) => x.item === c.item && x.who === c.who && !x.add && !c.add;
      return readButtonShop({ ...shop, changes: [...shop.changes.filter((x) => x.id !== c.id && !same(x)), c] });
    }
    case "unchange": return { ...shop, changes: shop.changes.filter((c) => c.id !== op.id) };
    default: return shop;
  }
}

/** One sale: the stock left after `n` pieces. → { ok, shop } | { ok: false, reason } */
export function sell(shop, id, n) {
  const e = shop.items.find((x) => x.id === id);
  if (!e) return { ok: false, reason: "gone" };
  if (e.locked) return { ok: false, reason: "locked" };
  if (!(Number.isInteger(n) && n >= 1 && n <= SHOP_LIMITS.buy)) return { ok: false, reason: "bad-amount" };
  if (e.stock === 0) return { ok: false, reason: "sold-out" };
  if (e.stock !== null && e.stock < n) return { ok: false, reason: "not-enough" };
  return { ok: true, shop: { ...shop, items: shop.items.map((x) => (x.id === id && x.stock !== null ? { ...x, stock: x.stock - n } : x)) } };
}

// ── Costs ───────────────────────────────────────────────────────────────────────────────────
/** A price as a cost, or null (no price, or its currency is gone). */
export function costOf(econ, price) {
  const p = readPrice(price);
  if (!p) return null;
  if (p.mode === "item") return { mode: "item", uuid: p.uuid, amount: p.amount };
  const cur = priceCurrency(econ, p);
  if (!cur) return null;
  const { list, values } = groupOf(econ, cur.id);
  return { mode: "economy", coin: cur.id, base: p.amount * values[list.indexOf(cur)] };
}
export const sameCost = (a, b) => (!a && !b) || Boolean(a && b && a.mode === b.mode && a.coin === b.coin && a.uuid === b.uuid && a.base === b.base && a.amount === b.amount);
export const timesCost = (cost, n) => (!cost ? null : cost.mode === "item" ? { ...cost, amount: cost.amount * n } : { ...cost, base: cost.base * n });
const worth = (c) => (c.mode === "item" ? c.amount : c.base);
const withWorth = (c, n) => (c.mode === "item" ? { ...c, amount: n } : { ...c, base: n });
const coinValue = (econ, coin) => { const { list, values } = groupOf(econ, coin); return values[list.findIndex((c) => c.id === coin)] ?? 1; };
/** Whether two costs are counted in the same thing (so one can be taken from the other). */
const alike = (econ, a, b) => a.mode === b.mode && (a.mode === "item" ? a.uuid === b.uuid : groupOf(econ, a.coin).list.some((c) => c.id === b.coin));

/**
 * What one piece of `entry` costs this buyer. → { cost, was (the listed cost when it differs, else null), used: [change] }
 * Percentages: with change given (auto) the price goes down to the group's smallest coin; without change it is rounded
 * to whole coins of its own currency, so it can still be paid exactly. 100% is free; anything less costs at least 1.
 */
export function entryCost(econ, shop, entry, actorId = null) {
  const listed = costOf(econ, entry.price);
  const mine = shop.changes.map((c, i) => ({ c, i })).filter(({ c }) => (c.item === "*" || c.item === entry.id) && (c.who === "all" || (actorId && c.who === actorId)));
  const rank = ({ c, i }) => (c.who === "all" ? 0 : 1e6) + (c.item === "*" ? 0 : 1e4) + i;
  const winner = mine.filter(({ c }) => !c.add).sort((a, b) => rank(b) - rank(a))[0]?.c ?? null;
  const extra = mine.filter(({ c }) => c.add).map(({ c }) => c);
  let from = listed;
  let off = 0;
  const used = [];
  if (winner?.mode === "price") { const c = costOf(econ, winner.price); if (c) { from = c; used.push(winner); } }
  else if (winner && from) { off += (worth(from) * winner.percent) / 100; used.push(winner); }
  if (!from) return { cost: null, was: null, used };
  for (const c of extra) {
    if (c.mode === "percent") { off += (worth(from) * c.percent) / 100; used.push(c); continue; }
    const to = costOf(econ, c.price);
    if (to && alike(econ, from, to)) { off += worth(from) - worth(to); used.push(c); }
  }
  const full = worth(from);
  const step = from.mode === "economy" && !shop.auto ? coinValue(econ, from.coin) : 1;
  const left = full - off;
  const cost = !off ? from : withWorth(from, left <= 0 ? 0 : Math.max(step, Math.round(left / step) * step));
  return { cost, was: listed && !sameCost(listed, cost) ? listed : null, used };
}

/** A cost in coins, the biggest first but never bigger than its own currency: [{ id, name, img, color, n }]. */
export function costParts(econ, cost) {
  if (cost?.mode !== "economy") return [];
  const { list, values } = groupOf(econ, cost.coin);
  const top = list.findIndex((c) => c.id === cost.coin);
  const out = [];
  let rest = cost.base;
  for (let i = top; i >= 0; i--) {
    const n = Math.floor(rest / values[i]);
    rest -= n * values[i];
    if (n) out.push({ id: list[i].id, name: list[i].name, img: list[i].img, color: list[i].color, n });
  }
  return out;
}

/**
 * What changed for this buyer since they chose a quantity: { [entryId]: cost } before and now → the entry ids whose
 * cost is another one now.
 */
export const costsChanged = (before, now) => Object.keys(before).filter((id) => id in now && !sameCost(before[id], now[id]));
