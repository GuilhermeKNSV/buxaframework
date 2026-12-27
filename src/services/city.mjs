import { MODULE_ID } from "../data/module.mjs";
import { readEconomy, readWallet, walletFlag, currencyOf } from "../core/economy/economy.mjs";
import { CITY_VERSION, editCity, newCity, readCity, groupById } from "../core/city/city.mjs";
import { addPeople, missingFor, movePerson, moveProblem } from "../core/city/needs.mjs";
import { conversionFor } from "../core/city/convert.mjs";
import { createStock } from "../core/city/stock.mjs";
import { round, readThing } from "../core/city/fields.mjs";
import { balance, passDays } from "../core/city/days.mjs";
import { buildProblem, built, nextKind, priceOf, upgraded } from "../core/city/build.mjs";
import { editLog, readLog, writeLog } from "../core/city/log.mjs";
import { asThing, createCityStock, isOwn, keysOf, linesOf, moneyOf } from "./city-stock.mjs";

/**
 * Cities (docs/CITY_PLAN.md). A city is a hidden-from-play "group" actor with the flag `city`; players observe it and every
 * change of theirs is a request ("city.*") that the active GM checks and writes, one at a time per city, so two players
 * never take the last ration together. The GM's own changes go down the same line.
 * deps: { gateway, authority, inventory, shop (pay), deliver(actor, source, n), docs { all(), create(data), byUuid(uuid) },
 *         batch, worldItem(uuid) → Promise, users(id), getEconomy(), workOf(actor, skill) → number,
 *         resolverOf(actor) → fn | null, reject(reason), newId(), now(), logger, notice(uuid) }
 */
export function createCities({ gateway, authority, inventory, shop, deliver, docs, batch, worldItem, users, getEconomy, workOf, resolverOf, reject, newId, now = () => Date.now(), logger, sheetClass = null }) {
  const flagsOf = (a) => a?._source?.flags?.[MODULE_ID] ?? {};
  const isCity = (a) => Boolean(flagsOf(a).city);
  const read = (a) => readCity(flagsOf(a).city);
  const log = (a) => readLog(flagsOf(a).cityLog);
  const store = createCityStock({ batch, worldItem });
  /** The last Pass Time of each city, kept by the GM who ran it until something else changes. */
  const last = new Map();

  function ctx() {
    const found = new Map();
    const actor = (uuid) => { if (!found.has(uuid)) found.set(uuid, docs.byUuid(uuid)); return found.get(uuid); };
    const scopes = new Map();
    return {
      econ: readEconomy(getEconomy()),
      level: (uuid, skill) => workOf(actor(uuid), skill),
      resolve: (uuid) => { if (!scopes.has(uuid)) scopes.set(uuid, resolverOf(actor(uuid))); return scopes.get(uuid); }
    };
  }
  const stateOf = (a) => ({ lines: linesOf(a), money: moneyOf(a) });
  const preview = (a, days) => passDays(read(a), stateOf(a), ctx(), days);
  const pace = (a, days) => balance(read(a), stateOf(a), ctx(), days);

  // ── One at a time per city ──────────────────────────────────────────────────────────────────
  const queue = new Map();
  function inLine(id, task) {
    const run = (queue.get(id) ?? Promise.resolve()).then(task, task);
    const rest = run.catch(() => {});
    queue.set(id, rest);
    rest.then(() => { if (queue.get(id) === rest) queue.delete(id); });
    return run;
  }
  const line = (kind, who, city, more) => ({ id: newId(), at: now(), day: city.day, kind, who, ...more });
  const stockOf = (a, c) => createStock({ ...stateOf(a), econ: ctx().econ, firstStore: c.groups.find((g) => g.side === "store")?.id ?? "" });
  async function save(a, next, entry) {
    try { return await store.commit(a, next, entry); } catch (error) { logger.error("the city could not be saved", error); return reject("write-failed"); }
  }

  /** The request, checked: who asks, the city as it is now, and the character they act with. */
  function open({ payload, senderId }, { gmOnly = false, actor: needsActor = false } = {}) {
    const user = users(senderId) ?? reject("not-allowed");
    const a = docs.byUuid(payload.cityUuid);
    if (!isCity(a) || !a.testUserPermission(user, "LIMITED")) reject("gone");
    if (gmOnly && !user.isGM) reject("not-allowed");
    const c = read(a) ?? reject("gone");
    const me = needsActor ? docs.byUuid(payload.actorUuid) : null;
    if (needsActor && (!me || isCity(me) || !me.testUserPermission(user, "OWNER"))) reject("no-character");
    return { user, a, c, me, who: me?.name ?? user.character?.name ?? user.name };
  }
  const door = (c, storeId, way, user) => {
    const g = groupById(c, storeId);
    if (!g && storeId) reject("gone");
    if (g && g.side !== "store") reject("gone");
    if (!user.isGM && g && (g.hidden || (g.parts.doors?.[way] ?? "players") === "gm")) reject("gm-only");
    return g;
  };
  const whole = (n, max = 1e9) => (Number.isInteger(n) && n >= 1 && n <= max ? n : reject("bad-amount"));

  // ── Warehouse ───────────────────────────────────────────────────────────────────────────────
  /** What a deposit would do, for the question before it. → conversionFor's answer */
  const conversion = (cityActor, item, qty) => (isOwn(item._source) ? null : conversionFor(read(cityActor), { keys: keysOf(item._source).concat(item.uuid), name: item.name, type: item.type }, qty, ctx()));

  /** payload: { cityUuid, actorUuid, itemId, quantity, store, convert: { ruleId, out } | null (what the player agreed to) } */
  async function deposit(req) {
    const { user, a, c, me, who } = open(req, { actor: true });
    const { payload } = req;
    const g = door(c, payload.store, "put", user) ?? reject("no-store");
    const item = me.items.get(payload.itemId) ?? reject("missing");
    let n = whole(payload.quantity);
    const turn = conversion(a, item, n);
    // What was agreed to and what would happen now must be the same, or the player is asked again.
    if (payload.convert ? turn?.out !== payload.convert.out || turn.rule.id !== payload.convert.ruleId : turn?.out > 0) reject("changed");
    if (payload.convert) n = turn.used;
    const from = asThing(item._source, item.uuid);
    const out = await inventory.takeOut(me, item.id, n);
    if (!out.ok) reject(out.reason);
    try {
      const st = stockOf(a, c);
      if (payload.convert) st.add(turn.to, turn.out, g.id);
      else if (isOwn(out.data)) st.lines().push({ id: null, keys: keysOf(out.data), name: out.data.name, type: out.data.type, img: out.data.img, store: g.id, n, own: true, data: out.data });
      else { const had = st.lines().length; st.add(from, n, g.id); if (st.lines().length > had) st.lines().at(-1).data = out.data; }
      await save(a, { lines: st.lines(), money: st.money() }, line("in", who, c, { to: g.name, lines: [{ thing: from, n }], ...(payload.convert ? { made: [{ thing: turn.to, n: turn.out }] } : {}) }));
    } catch (err) { await out.restore?.(); throw err; }
    return { n, name: item.name };
  }

  /** payload: { cityUuid, actorUuid, itemId, quantity } */
  async function withdraw(req) {
    const { user, a, c, me, who } = open(req, { actor: true });
    const st = stockOf(a, c);
    const l = st.lines().find((x) => x.id === req.payload.itemId) ?? reject("missing");
    const g = door(c, c.groups.some((x) => x.id === l.store) ? l.store : "", "take", user);
    const n = whole(req.payload.quantity);
    if (n > Math.floor(l.n)) reject("bad-amount");
    const item = a.items.get(l.id);
    const data = item.toObject();
    if (data.flags?.[MODULE_ID]) delete data.flags[MODULE_ID].stock;
    const got = await deliver(me, { uuid: l.keys[0] ?? item.uuid, _source: data, toObject: () => structuredClone(data) }, n);
    try { l.n = round(l.n - n); await save(a, { lines: st.lines() }, line("out", who, c, { to: g?.name ?? "", lines: [{ thing: asThing(data, item.uuid), n }] })); } catch (err) { await got.undo(); throw err; }
    await got.join();
    return { n, name: item.name };
  }

  /** Coins between a character's wallet and the city's. payload: { cityUuid, actorUuid, way: "in" | "out", coin, amount } */
  async function money(req) {
    const { a, c, me, who } = open(req, { actor: true });
    const econ = ctx().econ;
    const coin = currencyOf(econ, req.payload.coin) ?? reject("no-currency");
    if (econ.mode === "items") reject("no-currency");
    const n = whole(req.payload.amount);
    const st = stockOf(a, c);
    const lines = [{ thing: { kind: "coin", coin: coin.id }, n }];
    if (req.payload.way === "in") {
      const refund = await shop.pay(me, { mode: "economy", coin: coin.id, amount: n });
      try { st.add(lines[0].thing, n); await save(a, { money: st.money() }, line("money", who, c, { to: "in", lines })); } catch (err) { await refund(); throw err; }
      return { n };
    }
    if ((st.money()[coin.id] ?? 0) < n) reject("cannot-afford");
    const purse = (d) => gateway.updateFlag(me, "wallet", (cur) => { const b = readWallet(cur); return { ...(cur ?? {}), ...walletFlag({ ...b, [coin.id]: Math.max(0, (b[coin.id] ?? 0) + d) }) }; }, { context: { action: "city-money" } });
    st.money()[coin.id] = round(st.money()[coin.id] - n);
    await save(a, { money: st.money() }, line("money", who, c, { to: "out", lines }));
    const r = await purse(n);
    if (!r.ok || r.cancelled) { st.money()[coin.id] = round(st.money()[coin.id] + n); await save(a, { money: st.money() }, null); reject("write-failed"); }
    return { n };
  }

  /** The GM's hand: an amount, a new item out of nothing, another warehouse group. payload: { itemId | thing | coin, n?, store? } */
  async function set(req) {
    const { payload } = req;
    const { user, a, c, who } = open(req);
    const st = stockOf(a, c);
    const n = payload.n === undefined ? undefined : Number.isFinite(payload.n) && Math.abs(payload.n) <= 1e9 ? round(payload.n) : reject("bad-amount");
    if (payload.itemId) {
      const l = st.lines().find((x) => x.id === payload.itemId) ?? reject("missing");
      const was = l.n;
      if (payload.store !== undefined) {
        // Tidying up is for everyone who may use both places.
        if (c.groups.some((g) => g.id === l.store)) door(c, l.store, "take", user);
        door(c, payload.store, "put", user);
        const twin = l.own ? null : st.lines().find((x) => x !== l && !x.own && x.store === payload.store && x.name === l.name && x.type === l.type);
        if (twin) { twin.n = round(twin.n + l.n); l.n = 0; } else l.store = payload.store;
        await save(a, { lines: st.lines() }, null);
        return {};
      }
      if (!user.isGM || n === undefined) reject("not-allowed");
      l.n = n;
      await save(a, { lines: st.lines() }, line("set", who, c, { lines: [{ thing: asThing(a.items.get(l.id)._source, l.id), n: round(n - was) }] }));
      return {};
    }
    if (!user.isGM || n === undefined) reject("not-allowed");
    if (payload.coin) {
      const was = st.money()[payload.coin] ?? 0;
      st.money()[payload.coin] = n;
      await save(a, { money: st.money() }, line("set", who, c, { lines: [{ thing: { kind: "coin", coin: payload.coin }, n: round(n - was) }] }));
      return {};
    }
    const thing = readThing(payload.thing) ?? reject("missing");
    door(c, payload.store, "put", user);
    st.add(thing, n, payload.store);
    await save(a, { lines: st.lines(), money: st.money() }, line("set", who, c, { lines: [{ thing, n }] }));
    return {};
  }

  // ── People and buildings ────────────────────────────────────────────────────────────────────
  /** payload: { cityUuid, personId, group, quantity } */
  async function move(req) {
    const { user, a, c, who } = open(req);
    const { personId, group, quantity = null } = req.payload;
    const why = moveProblem(c, personId, group, ctx(), { gm: user.isGM, qty: quantity });
    if (why) reject(why.reason);
    const p = c.people.find((x) => x.id === personId);
    if (p.group === group) return {};
    await save(a, { city: movePerson(c, personId, group, quantity, newId()) }, line("move", who, c, { text: p.name, days: quantity ?? p.qty, to: groupById(c, group)?.name ?? "" }));
    return {};
  }

  /** Pays a building or a bonus from the warehouse or from the character. → { state (written with the change), refund() } */
  async function payFrom(from, bill, a, c, me) {
    if (!bill?.length) return { state: {}, refund: async () => {} };
    if (from !== "me") {
      const st = stockOf(a, c);
      if (!st.canPay(bill)) reject("cannot-afford");
      st.pay(bill);
      return { state: { lines: st.lines(), money: st.money() }, refund: async () => {} };
    }
    const undos = [];
    const refund = async () => { for (const u of undos.reverse()) await u(); };
    try { for (const l of bill) undos.push(await shop.pay(me, l.kind === "coin" ? { mode: "economy", coin: l.coin, amount: Math.ceil(l.n) } : { mode: "item", uuid: l.uuid, amount: Math.ceil(l.n) })); } catch (err) { await refund(); throw err; }
    return { state: {}, refund };
  }
  const pick = (options, id) => (options.length ? options.find((o) => o.id === id) ?? reject("changed") : null);

  /** payload: { cityUuid, kindId, groupId (an upgrade), optionId, name, from: "city" | "me", actorUuid } */
  async function build(req) {
    const { payload } = req;
    const { user, a, c, me, who } = open(req, { actor: payload.from === "me" });
    if (payload.groupId && nextKind(c, payload.groupId)?.id !== payload.kindId) reject("changed");
    const why = buildProblem(c, payload.kindId, ctx(), { gm: user.isGM });
    if (why) reject(why.reason);
    // The GM builds for free; players always pay.
    const bill = user.isGM && payload.from === "free" ? null : pick(priceOf(c, payload.kindId, payload.groupId), payload.optionId)?.lines;
    const paid = await payFrom(payload.from, bill, a, c, me);
    const id = payload.groupId || newId();
    const next = payload.groupId ? upgraded(c, id, payload.kindId) : built(c, payload.kindId, id, typeof payload.name === "string" ? payload.name : "");
    try { await save(a, { ...paid.state, city: next }, line(payload.groupId ? "up" : "build", who, c, { group: id, text: groupById(next, id).name, ...(bill?.length ? { lines: bill.map((l) => ({ thing: l, n: l.n })) } : {}) })); } catch (err) { await paid.refund(); throw err; }
    return { id, name: groupById(next, id).name };
  }

  /** The way of paying the players chose for a cost that lets them. payload: { cityUuid, costId, optionId } */
  async function choose(req) {
    const { user, a, c } = open(req);
    const cost = c.costs.find((x) => x.id === req.payload.costId) ?? reject("gone");
    if (!user.isGM && cost.by !== "players") reject("not-allowed");
    pick(cost.options, req.payload.optionId);
    await save(a, { city: editCity(c, { do: "set", in: "costs", id: cost.id, patch: { first: req.payload.optionId } }) }, null);
    return {};
  }
  /** Uses a bonus that lasts some days. payload: { cityUuid, modId } */
  async function boost(req) {
    const { a, c, who } = open(req);
    const m = c.mods.find((x) => x.id === req.payload.modId && x.how === "days" && !x.off) ?? reject("gone");
    const paid = await payFrom("city", m.lines, a, c, null);
    await save(a, { ...paid.state, city: editCity(c, { do: "set", in: "mods", id: m.id, patch: { left: m.left + m.days } }) }, line("boost", who, c, { text: m.name, days: m.days, lines: m.lines.map((l) => ({ thing: l, n: l.n })) }));
    return {};
  }

  // ── The GM ──────────────────────────────────────────────────────────────────────────────────
  async function pass(req) {
    const { a, c, who } = open(req, { gmOnly: true });
    const days = whole(req.payload.days, 3650);
    const r = passDays(c, stateOf(a), ctx(), days);
    const some = (l) => l.map((x) => ({ thing: x.thing, n: x.n }));
    last.set(a.uuid, await save(a, r, line("pass", who, r.city, { days, made: some(r.made), spent: some(r.spent), owed: some(r.owed), idle: r.idle })));
    return { days };
  }
  async function unpass(req) {
    const { a, c, who } = open(req, { gmOnly: true });
    const before = last.get(a.uuid) ?? reject("nothing-to-undo");
    last.delete(a.uuid);
    if (!(await store.revert(a, before, line("undo", who, c, { days: c.day - (before.flags.city?.day ?? 0) })))) reject("changed");
    return {};
  }
  const canUnpass = (a) => last.get(a?.uuid)?.rev === flagsOf(a).city?.rev;

  /** The GM's changes to how the city works. op: core/city editCity, or { do: "people", group, entries }. */
  async function edit(req) {
    const { a, c } = open(req, { gmOnly: true });
    const { op } = req.payload;
    if (op.do === "people") {
      const r = addPeople(c, op.group, op.entries);
      await save(a, { city: r.city }, null);
      const g = groupById(r.city, op.group);
      const short = op.entries.filter((e) => missingFor(e, g?.parts.people?.needs ?? [], ctx()).length).map((e) => e.name);
      return { refused: r.refused.map((e) => e.name), short };
    }
    const next = editCity(c, op) ?? reject("gone");
    // A warehouse group that goes leaves its things to the first one that stays.
    let lines = null;
    if (op.do === "del" && op.in === "groups" && c.groups.find((g) => g.id === op.id)?.side === "store") {
      const to = next.groups.find((g) => g.side === "store")?.id ?? "";
      lines = linesOf(a).map((l) => (l.store === op.id ? { ...l, store: to } : l));
    }
    await save(a, { city: next, ...(lines ? { lines } : {}) }, null);
    return {};
  }
  /** Notices. payload: { cityUuid, text, pin } | { cityUuid, id, set: { text?, pin? } | null } */
  async function board(req) {
    const { a, c, user } = open(req, { gmOnly: true });
    const { id, set: change, text, pin } = req.payload;
    if (!id && !String(text ?? "").trim()) reject("empty");
    const res = await gateway.updateFlag(a, "cityLog", (cur) => (id ? editLog(cur, id, change) : writeLog(cur, line("note", user.name, c, { text, pin: pin === true }))), { context: { action: "city-board" } });
    if (!res.ok || res.cancelled) reject("write-failed");
    return {};
  }

  /** Somebody died on a map (GM only). A named one stays, greyed; a stack has one less. The GM can put it back. */
  async function died(actorUuid) {
    for (const a of all()) {
      await inLine(a.id, async () => {
        const c = read(a);
        const p = c?.people.find((x) => x.uuid === actorUuid && !x.dead);
        if (!p) return;
        const op = !p.named && p.qty > 1 ? { do: "set", in: "people", id: p.id, patch: { qty: p.qty - 1 } } : p.named ? { do: "set", in: "people", id: p.id, patch: { dead: true } } : { do: "del", in: "people", id: p.id };
        await store.commit(a, { city: editCity(c, op) }, line("death", "", c, { text: p.name, to: groupById(c, p.group)?.name ?? "" }));
      }).catch((e) => logger.error("a death could not be written on the board", e));
    }
  }

  const all = () => docs.all().filter(isCity);
  async function create(name) {
    return docs.create({ name, type: "group", img: "icons/environment/settlement/city-hall.webp", ownership: { default: 2 }, flags: { [MODULE_ID]: { city: { ...newCity(), schemaVersion: CITY_VERSION, rev: 0 } }, ...(sheetClass ? { core: { sheetClass } } : {}) } });
  }

  const OPS = { deposit, withdraw, money, set, move, build, choose, boost, pass, unpass, edit, board };
  const line1 = (fn) => (req) => inLine(docs.byUuid(req.payload?.cityUuid)?.id ?? "", () => fn(req));
  function register() { for (const [k, fn] of Object.entries(OPS)) authority.register(`city.${k}`, line1(fn)); }
  const asks = Object.fromEntries(Object.keys(OPS).map((k) => [k, (payload) => shop.ask(`city.${k}`, payload)]));
  return { ...asks, register, create, all, isCity, read, log, ctx, stateOf, preview, pace, conversion, canUnpass, died, handlers: OPS };
}
