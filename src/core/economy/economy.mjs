import { isPlainObject } from "../deep.mjs";

/**
 * Economy (board 98; expanded by board 100, owner 2026-11-29). Pure.
 * World setting "economy" v2: { schemaVersion: 2, mode: "numbers" | "items" | "both", currencies: [currency] }
 *   currency = { id, name, img, color, group, per, item, rate, convert, active }
 *   group: currencies with the same group exchange with each other (Copper, Silver, Gold); "" = stands alone
 *     (Soul Shards). Inside a group the first one listed is the base; `per` = how many of the previous one make one.
 *   item: a world item uuid that is this currency in the inventory ("" = none); rate: how much one item is worth;
 *   convert: "Turn item into number" (right-click the item → Convert). active: shown and usable in the campaign.
 * v1 (board 98: { coins: [{ uuid, name, img, per }] }) reads as one group "coins" whose currencies are those items.
 * Balances: actor flag `wallet` = { schemaVersion: 1, balances: { [currencyId]: number } }.
 * A shop price: { amount, mode: "economy", coin: currencyId } | { amount, mode: "item", uuid }. stock: "one" | "unlimited".
 */
export const ECONOMY_VERSION = 2;
export const WALLET_VERSION = 1;
export const MONEY_MODES = Object.freeze(["numbers", "items", "both"]);
export const ECON_LIMITS = Object.freeze({ currencies: 24, per: 100000, amount: 1000000000, rate: 100000 });
export const STOCK = Object.freeze(["one", "unlimited"]);
const ID = /^[a-z0-9-]{1,40}$/;
const isHex = (c) => typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c);
const slug = (s) => String(s ?? "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "cur";
const int = (v, lo, hi, d) => (Number.isInteger(v) ? Math.min(hi, Math.max(lo, v)) : d);

export function readEconomy(raw) {
  const out = { schemaVersion: ECONOMY_VERSION, mode: "both", currencies: [] };
  if (!isPlainObject(raw)) return out;
  // Board 98's coin ladder: one exchange group of coin items, "Turn item into number" on.
  if (raw.schemaVersion === 1 && Array.isArray(raw.coins)) {
    const seen = new Set();
    for (const c of raw.coins.slice(0, ECON_LIMITS.currencies)) {
      if (!isPlainObject(c) || typeof c.uuid !== "string" || !c.uuid) continue;
      const base = slug(c.name);
      let id = base;
      while (seen.has(id)) id = `${id}-2`;
      // Past ID's 40 characters a v2 read drops it: a numbered suffix instead (ids that fit stay, wallets use them).
      for (let n = 2; id.length > 40 || seen.has(id); n++) id = `${base}-${n}`;
      seen.add(id);
      out.currencies.push({ id, name: String(c.name ?? "?").slice(0, 60), img: typeof c.img === "string" ? c.img : "", color: "#f2ca43", group: "coins",
        per: out.currencies.length === 0 ? 1 : int(c.per, 2, ECON_LIMITS.per, 10), item: c.uuid, rate: 1, convert: true, active: true });
    }
    return out;
  }
  if (raw.schemaVersion !== ECONOMY_VERSION) return out;
  out.mode = MONEY_MODES.includes(raw.mode) ? raw.mode : "both";
  const seen = new Set();
  for (const c of Array.isArray(raw.currencies) ? raw.currencies.slice(0, ECON_LIMITS.currencies) : []) {
    if (!isPlainObject(c) || !ID.test(c.id ?? "") || seen.has(c.id)) continue;
    seen.add(c.id);
    out.currencies.push({
      id: c.id, name: typeof c.name === "string" && c.name.trim() ? c.name.trim().slice(0, 60) : c.id, img: typeof c.img === "string" ? c.img.slice(0, 500) : "",
      color: isHex(c.color) ? c.color : "#f2ca43", group: typeof c.group === "string" ? c.group.trim().slice(0, 30) : "",
      per: int(c.per, 1, ECON_LIMITS.per, 1), item: typeof c.item === "string" ? c.item.slice(0, 300) : "", rate: int(c.rate, 1, ECON_LIMITS.rate, 1),
      convert: c.convert === true, active: c.active !== false
    });
  }
  return out;
}

export const activeCurrencies = (econ) => econ.currencies.filter((c) => c.active);
export const currencyOf = (econ, id) => econ.currencies.find((c) => c.id === id) ?? null;
/** The currency an inventory item stands for (its linked item), or null. */
export const currencyForItem = (econ, uuid) => (uuid ? econ.currencies.find((c) => c.item && c.item === uuid) ?? null : null);

/** A currency's exchange group, smallest first, with each one's worth in the group's base. → { list, values } */
export function groupOf(econ, id) {
  const c = currencyOf(econ, id);
  if (!c) return { list: [], values: [] };
  const list = c.group ? econ.currencies.filter((x) => x.group === c.group) : [c];
  const values = list.reduce((acc, x, i) => [...acc, i === 0 ? 1 : acc[i - 1] * Math.max(2, x.per)], []);
  return { list, values };
}

/** Kept for board 98 callers: the worth of each currency of a list (smallest first). */
export const coinValues = (econ) => econ.currencies.reduce((acc, c, i) => [...acc, i === 0 ? 1 : acc[i - 1] * Math.max(2, c.per)], []);

export function readWallet(flag) {
  const out = {};
  const b = isPlainObject(flag) && flag.schemaVersion === WALLET_VERSION && isPlainObject(flag.balances) ? flag.balances : {};
  for (const [k, v] of Object.entries(b)) if (ID.test(k) && Number.isFinite(v) && v > 0) out[k] = Math.floor(v);
  return out;
}
export const walletFlag = (balances) => ({ schemaVersion: WALLET_VERSION, balances });

/** What changed between two balances ({ [id]: after - before }, zeros left out). */
export function walletDelta(before, after) {
  const out = {};
  for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const d = (after[id] ?? 0) - (before[id] ?? 0);
    if (d) out[id] = d;
  }
  return out;
}

/** Undoes a delta on the current balances (never below zero), keeping changes made elsewhere meanwhile. */
export function revertDelta(current, delta) {
  const out = { ...current };
  for (const [id, d] of Object.entries(delta)) {
    const n = Math.max(0, (out[id] ?? 0) - d);
    if (n) out[id] = n; else delete out[id];
  }
  return out;
}

/**
 * Exchange inside a group. amount of `from` → as much of `to` as it makes; what can't make a whole one stays.
 * → { ok, get, spend, left } | { ok: false, reason: "not-linked" | "bad-amount" | "too-little" }
 */
export function exchangePlan(econ, fromId, toId, amount) {
  const from = currencyOf(econ, fromId);
  const to = currencyOf(econ, toId);
  if (!from || !to || fromId === toId || !from.group || from.group !== to.group) return { ok: false, reason: "not-linked" };
  if (!(Number.isInteger(amount) && amount >= 1)) return { ok: false, reason: "bad-amount" };
  const { list, values } = groupOf(econ, fromId);
  const vf = values[list.indexOf(from)];
  const vt = values[list.indexOf(to)];
  const get = Math.floor((amount * vf) / vt);
  if (get < 1) return { ok: false, reason: "too-little" };
  const spend = Math.ceil((get * vt) / vf);
  return { ok: true, get, spend, left: amount - spend };
}

/** How much `quantity` coin items of this currency are worth, in that currency (each item is worth its rate). */
export const coinWorth = (currency, quantity) => (Number.isInteger(quantity) && quantity > 0 ? quantity * Math.max(1, currency?.rate ?? 1) : 0);

/** "Turn item into number": how much `quantity` items of this currency are worth. */
export const convertAmount = (currency, quantity) => (currency?.convert ? coinWorth(currency, quantity) : 0);

/**
 * Paying `price` (group base units) from balances and coin items of one exchange group (list/values from groupOf).
 * Coin items count at their worth (coinWorth, as Convert does). Balances are spent first; a coin item worth more than
 * what is left gives the rest back as change. Change goes to balances (useNumbers) or as coin items (items only).
 * balances: { [id]: n }, items: [count per currency] → { ok, fromBalance, takeItems, giveBalance, giveItems } (arrays
 * per currency) | { ok: false, reason: "cannot-afford" | "no-change" }
 */
export function coinPayment({ list, values, balances, items, price, useNumbers, useItems }) {
  const rate = list.map((c) => Math.max(1, c.rate ?? 1));
  const bal = list.map((c) => (useNumbers ? balances[c.id] ?? 0 : 0));
  const own = list.map((c, i) => (useItems && c.item ? items[i] ?? 0 : 0));
  const plan = payPlan(list.map((c, i) => bal[i] + coinWorth(c, own[i])), values, price);
  if (!plan.ok) return plan;
  const fromBalance = plan.take.map((n, i) => Math.min(n, bal[i]));
  const takeItems = plan.take.map((n, i) => Math.ceil((n - fromBalance[i]) / rate[i]));
  // Change per currency: the plan's change plus what the taken coin items were worth above their share.
  const change = plan.give.map((n, i) => n + takeItems[i] * rate[i] - (plan.take[i] - fromBalance[i]));
  const none = list.map(() => 0);
  if (useNumbers) return { ok: true, fromBalance, takeItems, giveBalance: change, giveItems: none };
  // Items only: change as coin items, the most valuable first; what no coin item can make refuses the sale.
  let rest = change.reduce((s, n, i) => s + n * values[i], 0);
  const giveItems = [...none];
  const order = list.map((_, i) => i).filter((i) => list[i].item).sort((a, b) => values[b] * rate[b] - values[a] * rate[a]);
  for (const i of order) { giveItems[i] = Math.floor(rest / (values[i] * rate[i])); rest -= giveItems[i] * values[i] * rate[i]; }
  if (rest > 0) return { ok: false, reason: "no-change" };
  for (let i = 0; i < list.length; i++) { const both = Math.min(takeItems[i], giveItems[i]); takeItems[i] -= both; giveItems[i] -= both; }
  return { ok: true, fromBalance, takeItems, giveBalance: none, giveItems };
}

/** A price, read safely. → price | null */
export function readPrice(p) {
  if (!isPlainObject(p) || !(Number.isInteger(p.amount) && p.amount >= 1 && p.amount <= ECON_LIMITS.amount)) return null;
  if (p.mode === "economy" && typeof p.coin === "string" && p.coin) return { amount: p.amount, mode: "economy", coin: p.coin };
  if (p.mode === "item" && typeof p.uuid === "string" && p.uuid) return { amount: p.amount, mode: "item", uuid: p.uuid };
  return null;
}

/** A price's currency: its id, or (board 98 prices) the currency whose item it named. */
export const priceCurrency = (econ, price) => (price?.mode === "economy" ? currencyOf(econ, price.coin) ?? currencyForItem(econ, price.coin) : null);

/**
 * Paying a price in base units from a wallet. wallet: counts per currency (same order as values).
 * Pays with the biggest that fit, then breaks the smallest one that covers the rest and gives change.
 * → { ok, take: [counts], give: [counts] } | { ok: false, reason: "cannot-afford" }
 */
export function payPlan(wallet, values, price) {
  const have = values.map((_, i) => Math.max(0, Math.floor(wallet[i] ?? 0)));
  const total = have.reduce((s, n, i) => s + n * values[i], 0);
  if (total < price) return { ok: false, reason: "cannot-afford" };
  const take = values.map(() => 0);
  let rest = price;
  for (let i = values.length - 1; i >= 0 && rest > 0; i--) {
    const k = Math.min(have[i], Math.floor(rest / values[i]));
    take[i] = k;
    rest -= k * values[i];
  }
  let change = 0;
  if (rest > 0) {
    const i = values.findIndex((v, j) => have[j] - take[j] > 0 && v >= rest);
    if (i >= 0) { take[i] += 1; change = values[i] - rest; rest = 0; }
    else { for (let j = 0; j < values.length; j++) take[j] = have[j]; change = total - price; rest = 0; }
  }
  const give = values.map(() => 0);
  for (let i = values.length - 1; i >= 0 && change > 0; i--) { give[i] = Math.floor(change / values[i]); change -= give[i] * values[i]; }
  for (let i = 0; i < values.length; i++) { const both = Math.min(take[i], give[i]); take[i] -= both; give[i] -= both; }
  return { ok: true, take, give };
}

/** "12 Gold" for a price (names from the economy or the item's name). */
export function priceText(price, { econ, nameOf }) {
  if (!price) return "";
  const name = price.mode === "economy" ? priceCurrency(econ, price)?.name ?? nameOf(price.coin) : nameOf(price.uuid);
  return `${price.amount} ${name ?? "?"}`;
}

/** Editing the currency list (Economy window). op: { kind, ... } → next economy */
export function economyEdit(econ, op) {
  const list = econ.currencies;
  switch (op.kind) {
    case "mode": return MONEY_MODES.includes(op.value) ? { ...econ, mode: op.value } : econ;
    case "add": {
      if (list.length >= ECON_LIMITS.currencies) return econ;
      // A numbered suffix keeps the id inside ID's 40 characters ("x-2-2-2…" grew past it and readEconomy dropped it).
      const base = slug(op.name || "currency");
      let id = base;
      for (let n = 2; list.some((c) => c.id === id); n++) id = `${base}-${n}`;
      return { ...econ, currencies: [...list, { id, name: op.name || "Currency", img: "", color: "#f2ca43", group: "", per: 1, item: "", rate: 1, convert: false, active: true }] };
    }
    case "set": return readEconomy({ ...econ, currencies: list.map((c) => (c.id === op.id ? { ...c, ...op.patch } : c)) });
    case "move": {
      const from = list.findIndex((c) => c.id === op.id);
      const to = Math.max(0, Math.min(list.length - 1, from + op.by));
      if (from < 0 || from === to) return econ;
      const next = [...list];
      next.splice(to, 0, next.splice(from, 1)[0]);
      return { ...econ, currencies: next };
    }
    case "remove": return { ...econ, currencies: list.filter((c) => c.id !== op.id) };
    default: return econ;
  }
}
