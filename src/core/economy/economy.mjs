import { isPlainObject } from "../deep.mjs";

/**
 * Economy (board 98, owner 2026-11-29). Pure.
 * World setting "economy": { schemaVersion, coins: [{ uuid, name, img, per }] } — the coin ladder, smallest first.
 * coins[0] is the base (per = 1); coins[i].per = how many of coins[i-1] make one coins[i] (5 Copper = 1 Silver).
 * Coins are the GM's own world items; a character's coins are the items in its inventory that came from them.
 *
 * Shop price on a loot record (services/shop): price = { amount, mode: "economy", coin: uuid } (amount of that coin,
 * any coins of the ladder can pay it, change is given) | { amount, mode: "item", uuid } (that many of one item).
 * stock: "one" (sold once) | "unlimited" (the GM's copy stays; the buyer gets one).
 */
export const ECONOMY_VERSION = 1;
export const ECON_LIMITS = Object.freeze({ coins: 12, per: 100000, amount: 1000000000 });
export const STOCK = Object.freeze(["one", "unlimited"]);

export function readEconomy(raw) {
  const out = { schemaVersion: ECONOMY_VERSION, coins: [] };
  if (!isPlainObject(raw) || raw.schemaVersion !== ECONOMY_VERSION || !Array.isArray(raw.coins)) return out;
  const seen = new Set();
  for (const c of raw.coins) {
    if (out.coins.length >= ECON_LIMITS.coins) break;
    if (!isPlainObject(c) || typeof c.uuid !== "string" || !c.uuid || seen.has(c.uuid)) continue;
    seen.add(c.uuid);
    const per = out.coins.length === 0 ? 1 : Number.isInteger(c.per) && c.per >= 2 && c.per <= ECON_LIMITS.per ? c.per : 10;
    out.coins.push({ uuid: c.uuid, name: typeof c.name === "string" ? c.name.slice(0, 60) : "?", img: typeof c.img === "string" ? c.img : "", per });
  }
  return out;
}

/** Each coin's worth in the base coin. */
export const coinValues = (econ) => econ.coins.reduce((acc, c, i) => [...acc, i === 0 ? 1 : acc[i - 1] * c.per], []);

/** A price, read safely. → price | null */
export function readPrice(p) {
  if (!isPlainObject(p) || !(Number.isInteger(p.amount) && p.amount >= 1 && p.amount <= ECON_LIMITS.amount)) return null;
  if (p.mode === "economy" && typeof p.coin === "string" && p.coin) return { amount: p.amount, mode: "economy", coin: p.coin };
  if (p.mode === "item" && typeof p.uuid === "string" && p.uuid) return { amount: p.amount, mode: "item", uuid: p.uuid };
  return null;
}

/**
 * Paying a price in base coins from a wallet. wallet: counts per coin (same order as econ.coins).
 * Pays with the biggest coins that fit, then breaks the smallest coin that covers the rest and gives change in the
 * biggest coins below it. → { ok, take: [counts], give: [counts] } | { ok: false, reason: "cannot-afford" }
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
    // The smallest coin still in the wallet that covers what is left.
    const i = values.findIndex((v, j) => have[j] - take[j] > 0 && v >= rest);
    if (i >= 0) { take[i] += 1; change = values[i] - rest; rest = 0; }
    else {
      // Only small coins left and none covers it alone: pay with everything, the change comes back.
      for (let j = 0; j < values.length; j++) take[j] = have[j];
      change = total - price;
      rest = 0;
    }
  }
  const give = values.map(() => 0);
  for (let i = values.length - 1; i >= 0 && change > 0; i--) { give[i] = Math.floor(change / values[i]); change -= give[i] * values[i]; }
  // Coins taken and given back of the same kind cancel out.
  for (let i = 0; i < values.length; i++) { const both = Math.min(take[i], give[i]); take[i] -= both; give[i] -= both; }
  return { ok: true, take, give };
}

/** "12 Gold" for a price (names from the ladder or the item's name). */
export function priceText(price, { econ, nameOf }) {
  if (!price) return "";
  const name = price.mode === "economy" ? econ.coins.find((c) => c.uuid === price.coin)?.name ?? nameOf(price.coin) : nameOf(price.uuid);
  return `${price.amount} ${name ?? "?"}`;
}
