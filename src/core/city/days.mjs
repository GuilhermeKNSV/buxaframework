import { isActive, peopleOf, sideOf } from "./city.mjs";
import { round } from "./fields.mjs";
import { PARTS } from "./parts.mjs";
import { createStock, settle } from "./stock.mjs";

/**
 * Pass Time (docs/CITY_PLAN.md). Pure: it says what would happen, the service writes it. Every day, in this order and
 * always: production lands, then the bills are paid. Something with a period of N days happens on every Nth day.
 * ctx: { level(uuid, skillId), resolve(uuid) → fn(ref) | null, econ }
 */
const onTown = (city) => sideOf(city, "town").filter((g) => !g.off);
/** Every part of every working group, with its place in the registry: the hooks below are all Pass Time knows about parts. */
const working = (city, hook) => onTown(city).flatMap((group) => PARTS.filter((p) => p[hook] && group.parts[p.id]).map((p) => ({ p, v: group.parts[p.id], group })));
const weight = (city, list) => round(list.filter((p) => isActive(city, p)).reduce((s, p) => s + p.qty * p.times, 0));

/** Everything the groups bring in. → [{ group, name, row, what, n, base, percent, flat, every, store, people }] */
export function productions(city, ctx, mods = workingMods(city)) {
  const bonuses = [...working(city, "bonuses").flatMap(({ p, v }) => p.bonuses(v)), ...mods];
  return working(city, "lands").flatMap(({ p, v, group }) => p.lands(v, { group, people: peopleOf(city, group.id).filter((x) => isActive(city, x)), bonuses, ctx }).map((r) => ({ group: group.id, name: group.name, ...r })));
}

/** Everything that asks for payment. → [{ key, name, group, cost, every, times, options, by }] */
export function bills(city) {
  const asked = working(city, "asks").flatMap(({ p, v, group }) => p.asks(v, { heads: weight(city, peopleOf(city, group.id)) }).map((b) => ({ key: `${p.id}:${group.id}`, name: group.name, group: group.id, cost: "", by: "order", ...b })));
  // A group that feeds its own people instead takes them out of the common bills.
  const own = new Set(asked.filter((b) => b.instead).map((b) => b.group));
  const commons = weight(city, onTown(city).filter((g) => !own.has(g.id)).flatMap((g) => peopleOf(city, g.id)));
  const common = city.costs.filter((c) => !c.off).map((c) => ({ key: `cost:${c.id}`, name: c.name, group: "", cost: c.id, every: c.every, times: c.per === "city" ? 1 : commons, by: c.by,
    options: c.first ? [...c.options].sort((a, b) => (b.id === c.first) - (a.id === c.first)) : c.options }));
  return [...common, ...asked].filter((b) => b.times > 0 && b.options.some((o) => o.lines.length));
}

/** The city's bonuses that are working right now, for showing: "period" ones count when the city has what they need. */
export const workingMods = (city, stock = null) => city.mods.filter((m) => !m.off && (m.how === "always" || (m.how === "days" && m.left > 0) || (m.how === "period" && (m.left > 0 || !stock || !m.lines.length || stock.canPay(m.lines)))));

const label = (t) => (t.kind === "coin" ? `coin:${t.coin}` : `item:${t.uuid}`);
function tally() {
  const map = new Map();
  return { add(t, n, by) { const k = label(t); const was = map.get(k) ?? { thing: t, n: 0, by: [] }; was.n = round(was.n + n); if (by && !was.by.includes(by)) was.by.push(by); map.set(k, was); }, list: () => [...map.values()].filter((x) => x.n > 0) };
}

/**
 * → { city (day and bonuses moved on), lines, money, made, spent, owed: [{ thing, n (the debt at the end), by: [names] }], idle: [names of
 *     bonuses that had no item] }
 */
export function passDays(city, { lines, money }, ctx, days) {
  const firstStore = sideOf(city, "store")[0]?.id ?? "";
  const stock = createStock({ lines, money, econ: ctx.econ, firstStore });
  const made = tally();
  const spent = tally();
  const owed = tally();
  const idle = new Set();
  let mods = city.mods;
  // Who is there does not change while time passes, so the yields are worked out once per set of bonuses.
  const known = new Map();
  const due = bills(city);
  const turns = working(city, "turns").flatMap(({ p, v, group }) => p.turns(v).map((t) => ({ ...t, name: group.name, group: group.id })));
  for (let d = city.day + 1; d <= city.day + days; d++) {
    const on = (n) => d % n === 0;
    const now = [];
    for (const m of mods) {
      if (m.off) continue;
      if (m.how === "always" || (m.how === "days" && m.left > 0)) now.push(m);
      if (m.how === "period") {
        // Paid when it starts, then it works for its days.
        if (m.left <= 0) {
          const ok = !m.lines.length || stock.canPay(m.lines);
          if (ok) { stock.pay(m.lines); for (const l of m.lines) spent.add(l, l.n, m.name); mods = mods.map((x) => (x.id === m.id ? { ...x, left: m.days } : x)); now.push(m); } else idle.add(m.name);
        } else now.push(m);
      }
    }
    const key = now.map((m) => m.id).join();
    if (!known.has(key)) known.set(key, productions(city, ctx, now));
    for (const p of known.get(key)) if (on(p.every) && p.n > 0) { stock.add(p.what, p.n, p.store); made.add(p.what, p.n, p.name); }
    for (const t of turns) {
      if (!on(t.every)) continue;
      let k = 0;
      while (k < (t.times || 9999) && stock.canPay(t.take)) { stock.pay(t.take); for (const l of t.give) stock.add(l, l.n, t.store); k++; }
      if (!k) continue;
      for (const l of t.take) spent.add(l, l.n * k, t.name);
      for (const l of t.give) made.add(l, l.n * k, t.name);
    }
    for (const b of due) {
      if (!on(b.every)) continue;
      const r = settle(stock, b.options, b.times);
      if (!r) continue;
      for (const l of r.bill) spent.add(l, l.n, b.name);
      for (const l of r.short) owed.add(l, l.n, b.name);
    }
    mods = mods.map((m) => (m.left > 0 && !m.off ? { ...m, left: m.left - 1 } : m));
  }
  return { city: { ...city, day: city.day + days, mods }, lines: stock.lines(), money: stock.money(), made: made.list(), spent: spent.list(), owed: owed.list().map((o) => ({ ...o, n: Math.max(0, -stock.total(o.thing)) })).filter((o) => o.n > 0), idle: [...idle] };
}

/**
 * The Economy tab: what comes in and goes out of each thing over `days`, and how long the stock lasts at this pace.
 * → [{ thing, makes, needs, net, stock, lasts (days, null: it does not run out), from: [{ name, group, n }], to: [{ name, group, n }] }]
 */
export function balance(city, { lines, money }, ctx, days) {
  const stock = createStock({ lines, money, econ: ctx.econ });
  const rows = new Map();
  const at = (t) => { const k = label(t); if (!rows.has(k)) rows.set(k, { thing: t, makes: 0, needs: 0, from: [], to: [] }); return rows.get(k); };
  const put = (t, side, n, name, group) => { if (!(n > 0)) return; const r = at(t); r[side] = round(r[side] + n); r[side === "makes" ? "from" : "to"].push({ name, group, n: round(n) }); };
  for (const p of productions(city, ctx, workingMods(city, stock))) put(p.what, "makes", (p.n * days) / p.every, p.name, p.group);
  for (const { p, v, group } of working(city, "turns")) for (const t of p.turns(v)) {
    for (const l of t.take) put(l, "needs", (l.n * (t.times || 1) * days) / t.every, group.name, group.id);
    for (const l of t.give) put(l, "makes", (l.n * (t.times || 1) * days) / t.every, group.name, group.id);
  }
  for (const b of bills(city)) {
    // The option it would pay with today.
    const mult = (o) => o.lines.map((l) => ({ ...l, n: l.n * b.times }));
    const o = b.options.find((x) => x.lines.length && stock.canPay(mult(x))) ?? b.options.find((x) => x.lines.length);
    for (const l of o.lines) put(l, "needs", (l.n * b.times * days) / b.every, b.name, b.group);
  }
  return [...rows.values()].map((r) => {
    const net = round(r.makes - r.needs);
    const have = stock.total(r.thing);
    return { ...r, net, stock: have, lasts: net < 0 ? Math.max(0, Math.floor((have / -net) * days)) : null };
  });
}
