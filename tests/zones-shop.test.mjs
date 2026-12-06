import { describe, it, expect, vi } from "vitest";
import { readArea, kindOfRegion, samplePath, firstForbidden, areaFlag } from "../src/core/scene/areas.mjs";
import { readEconomy, coinValues, payPlan, readPrice, priceText } from "../src/core/economy/economy.mjs";
import { createShop } from "../src/services/shop.mjs";
import { AuthorityRejection } from "../src/services/authority.mjs";

describe("zone kinds (board 98)", () => {
  it("reads the area flag and keeps linked teleports as teleport", () => {
    expect(readArea(areaFlag("shop"))).toEqual({ kind: "shop" });
    expect(readArea({ schemaVersion: 2, kind: "shop" })).toBeNull();
    expect(kindOfRegion({ zone: { schemaVersion: 1, to: "b" } })).toBe("teleport");
    expect(kindOfRegion({ area: areaFlag("forbidden") })).toBe("forbidden");
    expect(kindOfRegion({})).toBeNull();
  });
  it("a walk into a forbidden zone is caught; a teleport step and moving inside are not", () => {
    const box = { id: "z", inside: false, test: (p) => p.x >= 100 && p.x <= 200 };
    const walk = samplePath([{ x: 0, y: 0 }, { x: 300, y: 0 }], 50);
    expect(firstForbidden(walk, [box])).toBe("z");
    expect(firstForbidden(samplePath([{ x: 0, y: 0 }, { x: 300, y: 0, displace: true }], 50), [box])).toBeNull();
    expect(firstForbidden(walk, [{ ...box, inside: true }])).toBeNull();
    expect(firstForbidden(samplePath([{ x: 0, y: 0 }, { x: 90, y: 0 }], 50), [box])).toBeNull();
  });
});

describe("economy", () => {
  const econ = readEconomy({ schemaVersion: 1, coins: [{ uuid: "cp", name: "Copper" }, { uuid: "sp", name: "Silver", per: 5 }, { uuid: "gp", name: "Gold", per: 5 }] });
  const values = coinValues(econ);
  it("builds the ladder", () => {
    expect(values).toEqual([1, 5, 25]);
    expect(econ.currencies.map((c) => [c.id, c.group, c.item])).toEqual([["copper", "coins", "cp"], ["silver", "coins", "sp"], ["gold", "coins", "gp"]]);
  });
  it("pays with the biggest coins that fit, breaks one coin and gives change", () => {
    expect(payPlan([0, 0, 2], values, 25)).toEqual({ ok: true, take: [0, 0, 1], give: [0, 0, 0] });
    // 7 copper's worth with only gold: one gold, 18 back as 3 silver 3 copper.
    expect(payPlan([0, 0, 1], values, 7)).toEqual({ ok: true, take: [0, 0, 1], give: [3, 3, 0] });
    expect(payPlan([3, 1, 0], values, 7)).toEqual({ ok: true, take: [2, 1, 0], give: [0, 0, 0] });
    expect(payPlan([1, 0, 0], values, 7)).toEqual({ ok: false, reason: "cannot-afford" });
    // Many small coins, none covers the rest alone.
    expect(payPlan([10, 0, 0], values, 7).ok).toBe(true);
  });
  it("prices", () => {
    expect(readPrice({ amount: 12, mode: "economy", coin: "gp" })).toEqual({ amount: 12, mode: "economy", coin: "gp" });
    expect(readPrice({ amount: 0, mode: "item", uuid: "x" })).toBeNull();
    expect(priceText({ amount: 3, mode: "item", uuid: "tok" }, { econ, nameOf: () => "Monster Token" })).toBe("3 Monster Token");
    expect(priceText({ amount: 12, mode: "economy", coin: "gp" }, { econ, nameOf: () => null })).toBe("12 Gold");
  });
});

describe("shop service", () => {
  const legacy = { schemaVersion: 1, coins: [{ uuid: "Item.cp", name: "Copper" }, { uuid: "Item.sp", name: "Silver", per: 5 }, { uuid: "Item.gp", name: "Gold", per: 5 }] };
  function setup({ wallet = { gp: 1 }, price = { amount: 7, mode: "economy", coin: "copper" }, inside = true, gateway = null, econ = legacy } = {}) {
    const items = new Map();
    let n = 0;
    const add = (uuid, qty) => { const id = `i${++n}`; items.set(id, { id, name: uuid, type: "loot", _stats: { duplicateSource: `Item.${uuid}` }, _source: { flags: {} }, quantity: qty }); return id; };
    for (const [u, q] of Object.entries(wallet)) add(u, q);
    const actor = { uuid: "Actor.a", name: "Aria", items: { get: (id) => items.get(id) }, _source: { flags: { buxaframework: {} } }, update: vi.fn(async (u) => { actor._source.flags.buxaframework.wallet = u["flags.buxaframework.wallet"]; }) };
    const inventory = {
      itemsOf: () => [...items.values()].map((i) => ({ id: i.id, quantity: i.quantity })),
      takeOut: vi.fn(async (_a, id, k) => { const it = items.get(id); it.quantity -= k; if (!it.quantity) items.delete(id); return { ok: true, restore: async () => {} }; }),
      receive: vi.fn(async (_a, data) => { const id = add(data._stats?.duplicateSource?.slice(5) ?? data.name, data.system.quantity); return { ok: true, id, undo: async () => items.delete(id), join: async () => {} }; })
    };
    const scene = { id: "s", regions: [{ _source: { flags: { buxaframework: { area: areaFlag("shop") } } }, testPoint: () => inside }] };
    let loot = { items: { r1: { id: "r1", x: 0, y: 0, size: 100, quantity: 1, name: "Dagger", data: { name: "Dagger", system: {} }, price, rev: 0 } } };
    const reject = (why) => { throw new AuthorityRejection(why); };
    const lootSvc = { internals: { lootOf: () => loot, writeLoot: async (_s, produce) => { loot = produce(loot); }, requester: async () => ({ actor }), reject, F: { scene: () => scene, user: (id) => ({ isGM: id === "gm" }) } }, setSaleCheck: vi.fn() };
    const world = (uuid) => ({ uuid, name: uuid, type: "loot", toObject: () => ({ name: uuid, type: "loot", system: {} }) });
    const authority = { register: vi.fn() };
    const shop = createShop({ authority, inventory, loot: lootSvc, getEconomy: () => econ, worldItem: world, gateway, logger: { error: () => {} } });
    shop.register();
    shown = () => loot.items.r1?.price;
    const has = (u) => [...items.values()].filter((i) => i._stats.duplicateSource === `Item.${u}`).reduce((s, i) => s + i.quantity, 0);
    return { shop, has, loot: () => loot, lootSvc, actor, authority, inventory };
  }
  // The client sends the price it showed: by default the record's price as it is when the request is made.
  let shown = () => undefined;
  const req = (p = {}) => ({ payload: { sceneId: "s", recordId: "r1", actorUuid: "Actor.a", price: shown(), ...p }, senderId: "player" });

  it("buys: item arrives, coin broken, change given, record gone", async () => {
    const t = setup({ wallet: { gp: 1 }, price: { amount: 7, mode: "economy", coin: "Item.cp" } });
    const res = await t.shop.handlers.handleBuy(req());
    expect(res.name).toBe("Dagger");
    // Board 100: change goes back as balance (the world uses numbers and items).
    expect([t.has("gp"), t.has("sp"), t.has("cp")]).toEqual([0, 0, 0]);
    expect(t.actor._source.flags.buxaframework.wallet.balances).toEqual({ silver: 3, copper: 3 });
    expect(t.loot().items.r1).toBeUndefined();
    expect(t.lootSvc.setSaleCheck).toHaveBeenCalled();
  });
  it("refuses when it can't be paid, is outside a shop or has no price", async () => {
    await expect(setup({ wallet: { cp: 2 } }).shop.handlers.handleBuy(req())).rejects.toThrow("cannot-afford");
    await expect(setup({ inside: false }).shop.handlers.handleBuy(req())).rejects.toThrow("not-for-sale");
    await expect(setup({ price: null }).shop.handlers.handleBuy(req())).rejects.toThrow("no-price");
  });
  it("a failed wallet write ({ ok: false }) refuses the sale: coins back, item gone, record stays", async () => {
    const gateway = { update: vi.fn(async () => ({ ok: false, reason: "write-failed" })) };
    const t = setup({ wallet: { gp: 1 }, price: { amount: 7, mode: "economy", coin: "Item.cp" }, gateway });
    await expect(t.shop.handlers.handleBuy(req())).rejects.toThrow("write-failed");
    expect(t.has("Dagger")).toBe(0);
    expect(t.loot().items.r1).toBeDefined();
    expect(t.actor._source.flags.buxaframework.wallet).toBeUndefined();
  });
  it("a wallet write cancelled by a preUpdate hook refuses the sale (not delivered unpaid)", async () => {
    const gateway = { update: vi.fn(async () => ({ ok: true, changed: false, cancelled: true })) };
    const t = setup({ wallet: { gp: 1 }, price: { amount: 7, mode: "economy", coin: "Item.cp" }, gateway });
    await expect(t.shop.handlers.handleBuy(req())).rejects.toThrow("write-failed");
    expect(t.has("Dagger")).toBe(0);
    expect(t.loot().items.r1).toBeDefined();
  });
  it("two buys by one character at once (double click, unlimited stock) pay twice or the second is refused", async () => {
    const t = setup({ wallet: {}, price: { amount: 7, mode: "economy", coin: "copper" } });
    t.loot().items.r1.stock = "unlimited";
    t.actor._source.flags.buxaframework.wallet = { schemaVersion: 1, balances: { copper: 10 } };
    // A real actor update takes a moment to land in _source.
    t.actor.update.mockImplementation((u) => new Promise((ok) => setTimeout(() => { t.actor._source.flags.buxaframework.wallet = u["flags.buxaframework.wallet"]; ok(); }, 5)));
    const handler = t.authority.register.mock.calls.find(([op]) => op === "shop.buy")[1];
    const results = await Promise.allSettled([handler(req()), handler(req())]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(t.has("Dagger")).toBe(1);
    expect(t.actor._source.flags.buxaframework.wallet.balances).toEqual({ copper: 3 });
  });
  it("a coin item counts at its worth (quantity × rate), like Convert", async () => {
    const bar = (mode) => ({ schemaVersion: 2, mode, currencies: [{ id: "gold", name: "Gold", item: "Item.bar", rate: 10, convert: true }] });
    const price = { amount: 7, mode: "economy", coin: "gold" };
    // One gold bar is worth 10 gold: it pays 7, 3 come back as balance.
    const t = setup({ wallet: { bar: 1 }, price, econ: bar("both") });
    await t.shop.handlers.handleBuy(req());
    expect(t.has("bar")).toBe(0);
    expect(t.actor._source.flags.buxaframework.wallet.balances).toEqual({ gold: 3 });
    // Items only: an exact price takes the bar; change no coin item can make refuses the sale (nothing lost).
    const exact = setup({ wallet: { bar: 1 }, price: { ...price, amount: 10 }, econ: bar("items") });
    await exact.shop.handlers.handleBuy(req());
    expect([exact.has("bar"), exact.has("Dagger")]).toEqual([0, 1]);
    const odd = setup({ wallet: { bar: 1 }, price, econ: bar("items") });
    await expect(odd.shop.handlers.handleBuy(req())).rejects.toThrow("no-change");
    expect([odd.has("bar"), odd.has("Dagger")]).toEqual([1, 0]);
    // Balances first, then the bar; 25 from 5 balance + 2 bars (20).
    const mixed = setup({ wallet: { bar: 3 }, price: { ...price, amount: 25 }, econ: bar("both") });
    mixed.actor._source.flags.buxaframework.wallet = { schemaVersion: 1, balances: { gold: 5 } };
    await mixed.shop.handlers.handleBuy(req());
    expect(mixed.has("bar")).toBe(1);
    expect(mixed.actor._source.flags.buxaframework.wallet.balances).toEqual({});
  });
  it("a failed sale refunds only what it took: wallet changes made meanwhile stay", async () => {
    const t = setup({ wallet: { gp: 1 }, price: { amount: 7, mode: "economy", coin: "Item.cp" } });
    const flags = t.actor._source.flags.buxaframework;
    t.actor.update.mockImplementation(async (u) => {
      flags.wallet = u["flags.buxaframework.wallet"];
      if (t.actor.update.mock.calls.length > 1) return;
      // Meanwhile: the GM gives 2 gold, and the record changes so the sale fails after paying.
      flags.wallet = { schemaVersion: 1, balances: { ...flags.wallet.balances, gold: 2 } };
      t.loot().items.r1 = { ...t.loot().items.r1, rev: 9 };
    });
    await expect(t.shop.handlers.handleBuy(req())).rejects.toThrow("changed");
    expect(flags.wallet.balances).toEqual({ gold: 2 });
    expect(t.has("Dagger")).toBe(0);
  });
  it("refuses with price-changed when the GM changed the price after the player saw it (any stock)", async () => {
    const t = setup({ wallet: {}, price: { amount: 7, mode: "economy", coin: "copper" } });
    t.loot().items.r1.stock = "unlimited";
    t.actor._source.flags.buxaframework.wallet = { schemaVersion: 1, balances: { copper: 50 } };
    const seen = req();
    await t.shop.handlers.handlePrice({ ...req({ price: { amount: 40, mode: "economy", coin: "copper" }, stock: "unlimited" }), senderId: "gm" });
    await expect(t.shop.handlers.handleBuy(seen)).rejects.toThrow("price-changed");
    expect(t.has("Dagger")).toBe(0);
    expect(t.actor._source.flags.buxaframework.wallet.balances).toEqual({ copper: 50 });
    // No price sent counts as not seen; the same price (normalised) goes through.
    await expect(t.shop.handlers.handleBuy(req({ price: undefined }))).rejects.toThrow("price-changed");
    await t.shop.handlers.handleBuy(req({ price: { coin: "copper", mode: "economy", amount: 40, extra: 1 } }));
    expect(t.actor._source.flags.buxaframework.wallet.balances).toEqual({ copper: 10 });
  });
  it("an item price is not paid with the item just bought (a copy of the price item)", async () => {
    const t = setup({ wallet: { tok: 1 }, price: { amount: 2, mode: "item", uuid: "Item.tok" } });
    t.loot().items.r1.data = { name: "tok", type: "loot", system: {} };
    await expect(t.shop.handlers.handleBuy(req())).rejects.toThrow("cannot-afford");
    expect(t.has("tok")).toBe(1);
    expect(t.loot().items.r1).toBeDefined();
    // Enough of its own: pays 2, keeps the one bought.
    const ok = setup({ wallet: { tok: 2 }, price: { amount: 2, mode: "item", uuid: "Item.tok" } });
    ok.loot().items.r1.data = { name: "tok", type: "loot", system: {} };
    await ok.shop.handlers.handleBuy(req());
    expect(ok.has("tok")).toBe(1);
    expect(ok.loot().items.r1).toBeUndefined();
    // Paid first, so a delivery that fails (no room) refunds the payment and the record stays.
    const full = setup({ wallet: {}, price: { amount: 7, mode: "economy", coin: "copper" } });
    full.actor._source.flags.buxaframework.wallet = { schemaVersion: 1, balances: { copper: 10 } };
    full.inventory.receive.mockResolvedValueOnce({ ok: false, reason: "no-room" });
    await expect(full.shop.handlers.handleBuy(req())).rejects.toThrow("no-room");
    expect(full.actor._source.flags.buxaframework.wallet.balances).toEqual({ copper: 10 });
    expect(full.loot().items.r1).toBeDefined();
  });
  it("only the GM sets prices", async () => {
    const t = setup();
    await expect(t.shop.handlers.handlePrice(req({ price: { amount: 3, mode: "item", uuid: "Item.tok" } }))).rejects.toThrow("not-allowed");
    await t.shop.handlers.handlePrice({ ...req({ price: { amount: 3, mode: "item", uuid: "Item.tok" }, stock: "unlimited" }), senderId: "gm" });
    expect(t.loot().items.r1).toMatchObject({ price: { amount: 3, mode: "item", uuid: "Item.tok" }, stock: "unlimited" });
  });
});

describe("named zones (board 99)", async () => {
  const { readArea, readNamed, areaFlag } = await import("../src/core/scene/areas.mjs");
  it("keeps its settings, clamped; defaults are sensible", () => {
    expect(readArea(areaFlag("named")).named).toEqual({ title: "", subtitle: "", style: "center", color: "#f2e6c8", seconds: 4, sound: "", once: false });
    expect(readNamed({ title: " Basic Village ", style: "cinematic", seconds: 99, color: "red", once: true })).toMatchObject({ title: "Basic Village", style: "cinematic", seconds: 12, color: "#f2e6c8", once: true });
    expect(readArea({ schemaVersion: 1, kind: "shop" })).toEqual({ kind: "shop" });
  });
});

describe("expanded economy (board 100)", async () => {
  const { readEconomy, exchangePlan, convertAmount, economyEdit, groupOf, priceCurrency, readWallet, walletFlag } = await import("../src/core/economy/economy.mjs");
  const econ = readEconomy({ schemaVersion: 2, mode: "both", currencies: [
    { id: "copper", name: "Copper", group: "coins" }, { id: "silver", name: "Silver", group: "coins", per: 5 }, { id: "gold", name: "Gold", group: "coins", per: 5, item: "Item.gp", convert: true, rate: 1 },
    { id: "shards", name: "Soul Shards" }] });
  it("groups exchange; standalone currencies don't", () => {
    expect(groupOf(econ, "gold").values).toEqual([1, 5, 25]);
    expect(exchangePlan(econ, "silver", "gold", 23)).toEqual({ ok: true, get: 4, spend: 20, left: 3 });
    expect(exchangePlan(econ, "gold", "copper", 2)).toEqual({ ok: true, get: 50, spend: 2, left: 0 });
    expect(exchangePlan(econ, "silver", "gold", 3)).toEqual({ ok: false, reason: "too-little" });
    expect(exchangePlan(econ, "gold", "shards", 1).reason).toBe("not-linked");
  });
  it("coin items turn into numbers; old prices find their currency", () => {
    expect(convertAmount(econ.currencies[2], 150)).toBe(150);
    expect(convertAmount(econ.currencies[0], 150)).toBe(0);
    expect(priceCurrency(econ, { mode: "economy", coin: "Item.gp" }).id).toBe("gold");
    expect(readWallet(walletFlag({ gold: 12.7, bad: -1 }))).toEqual({ gold: 12 });
  });
  it("edits the list", () => {
    let e = economyEdit(econ, { kind: "add", name: "Arena Points" });
    expect(e.currencies.at(-1)).toMatchObject({ id: "arena-points", group: "", active: true });
    e = economyEdit(e, { kind: "set", id: "arena-points", patch: { active: false } });
    expect(e.currencies.at(-1).active).toBe(false);
    expect(economyEdit(e, { kind: "move", id: "shards", by: -10 }).currencies[0].id).toBe("shards");
    expect(economyEdit(e, { kind: "mode", value: "numbers" }).mode).toBe("numbers");
  });
  it("adding the same name many times keeps every new currency (ids stay valid)", () => {
    let e = readEconomy({ schemaVersion: 2, currencies: [] });
    for (let i = 0; i < 24; i++) e = economyEdit(e, { kind: "add", name: "New currency" });
    expect(e.currencies).toHaveLength(24);
    expect(e.currencies[2].id).toBe("new-currency-3");
    expect(readEconomy({ ...e, schemaVersion: 2 }).currencies).toHaveLength(24);
  });
});
