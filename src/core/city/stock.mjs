import { coinPayment, currencyOf, groupOf } from "../economy/economy.mjs";
import { isThing } from "./convert.mjs";
import { round } from "./fields.mjs";

/**
 * The city's stock while something is worked out: nothing here writes. Amounts can be halves and can be owed.
 * line:  { id (its item, null: not made yet), keys, name, type, img, store, n, own (it keeps its own state: never spent) }
 * money: { [currency id]: n }.   A coin in a world where coins are only items is that item.
 */
export function createStock({ lines, money, econ, firstStore = "" }) {
  const all = lines.map((l) => ({ ...l }));
  const purse = { ...money };
  /** The item a coin stands for when the world keeps no numbers. */
  const real = (t) => {
    if (t?.kind !== "coin" || econ.mode !== "items") return t;
    const c = currencyOf(econ, t.coin);
    return c?.item ? { kind: "item", uuid: c.item, name: c.name, img: c.img, type: "" } : t;
  };
  const of = (t) => all.filter((l) => !l.own && isThing(l, t));
  const base = (coin, n) => { const { list, values } = groupOf(econ, coin); return { list, values, price: n * values[list.findIndex((c) => c.id === coin)] }; };

  /** How coins of the same family pay this, or null when they cannot. */
  function coins(coin, n) {
    const { list, values, price } = base(coin, n);
    if (!list.length) return null;
    if (!Number.isInteger(round(price))) return (purse[coin] ?? 0) >= n ? { [coin]: round((purse[coin] ?? 0) - n) } : null;
    const whole = Object.fromEntries(list.map((c) => [c.id, Math.max(0, Math.floor(purse[c.id] ?? 0))]));
    const p = coinPayment({ list, values, balances: whole, items: [], price: round(price), useNumbers: true, useItems: false });
    return p.ok ? Object.fromEntries(list.map((c, i) => [c.id, round((purse[c.id] ?? 0) - p.fromBalance[i] + p.giveBalance[i])])) : null;
  }

  function total(thing) {
    const t = real(thing);
    return t.kind === "coin" ? round(purse[t.coin] ?? 0) : round(of(t).reduce((s, l) => s + l.n, 0));
  }
  /** The same thing named twice in one bill counts together. */
  const joined = (bill) => bill.reduce((acc, b) => {
    const t = real(b);
    const was = acc.find((x) => x.kind === t.kind && (t.kind === "coin" ? x.coin === t.coin : x.uuid === t.uuid));
    if (was) was.n = round(was.n + b.n); else acc.push({ ...t, n: round(b.n) });
    return acc;
  }, []).filter((x) => x.n > 0);

  function add(thing, n, store = "") {
    const t = real(thing);
    if (!(n > 0)) return;
    if (t.kind === "coin") { purse[t.coin] = round((purse[t.coin] ?? 0) + n); return; }
    let left = n;
    // What is owed comes first, wherever it stands.
    for (const l of of(t)) if (l.n < 0 && left > 0) { const k = Math.min(left, -l.n); l.n = round(l.n + k); left = round(left - k); }
    if (left <= 0) return;
    const to = store || firstStore;
    const line = of(t).find((l) => l.store === to);
    if (line) line.n = round(line.n + left);
    else all.push({ id: null, keys: [t.uuid], name: t.name, type: t.type, img: t.img, store: to, n: round(left), own: false, thing: t });
  }
  /** Takes what there is; the rest is owed. */
  function take(thing, n) {
    const t = real(thing);
    if (!(n > 0)) return;
    if (t.kind === "coin") { const paid = coins(t.coin, n); if (paid) Object.assign(purse, paid); else purse[t.coin] = round((purse[t.coin] ?? 0) - n); return; }
    let left = n;
    for (const l of of(t)) if (l.n > 0 && left > 0) { const k = Math.min(left, l.n); l.n = round(l.n - k); left = round(left - k); }
    if (left <= 0) return;
    const line = of(t)[0];
    if (line) line.n = round(line.n - left);
    else all.push({ id: null, keys: [t.uuid], name: t.name, type: t.type, img: t.img, store: firstStore, n: round(-left), own: false, thing: t });
  }
  /** Can the whole bill be paid now? Coins of one family are tried together, so two bills never count the same gold. */
  function canPay(bill) {
    const list = joined(bill);
    if (!list.filter((b) => b.kind === "item").every((b) => total(b) >= b.n)) return false;
    const was = { ...purse };
    const ok = list.filter((b) => b.kind === "coin").every((b) => { const p = coins(b.coin, b.n); if (p) Object.assign(purse, p); return Boolean(p); });
    for (const k of Object.keys(purse)) if (k in was) purse[k] = was[k]; else delete purse[k];
    return ok;
  }
  const pay = (bill) => { for (const b of joined(bill)) take(b, b.n); };
  return { add, take, total, canPay, pay, lines: () => all, money: () => purse };
}

/** A bill with its options: the first one that can be paid whole, or the first one of all, on credit. → { option, short } */
export function settle(stock, options, times) {
  const bills = options.map((o) => o.lines.map((l) => ({ ...l, n: round(l.n * times) }))).filter((b) => b.some((l) => l.n > 0));
  if (!bills.length) return null;
  const i = bills.findIndex((b) => stock.canPay(b));
  const bill = bills[Math.max(0, i)];
  const before = bill.map((l) => stock.total(l));
  stock.pay(bill);
  // What was missing: only the part under zero that this bill added.
  const owed = i >= 0 ? [] : bill.map((l, k) => ({ ...l, n: round(Math.min(l.n, l.n - Math.max(0, before[k]))) })).filter((l) => l.n > 0);
  return { bill, short: owed };
}

/** How an amount is kept on an item: Foundry's whole, never negative quantity, and the rest beside it. */
export const splitAmount = (n) => { const quantity = Math.max(0, Math.floor(round(n))); return { quantity, rest: round(n - quantity) }; };
export const amountOf = (quantity, rest) => round((Number(quantity) || 0) + (Number(rest) || 0));
