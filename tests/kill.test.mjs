import { describe, it, expect, vi } from "vitest";
import fc from "fast-check";
import { makeEntry, entryProblem, readDrops, withRange, presetWeights, quantityOdds, rollEntry, makeKill, killState, groundDrops, corpseLeft, carriedLoot, DROPS_VERSION } from "../src/core/combat/drops.mjs";
import { createKill, CORPSE_TINT } from "../src/services/kill.mjs";
import { AuthorityRejection } from "../src/services/authority.mjs";

const entry = (over = {}) => ({ ...makeEntry("e1", { _id: "x", name: "Fang", type: "loot", system: { quantity: 1 } }), ...over });
const seq = (...xs) => { let i = 0; return () => xs[i++ % xs.length]; };

describe("drop tables: core (M10-2)", () => {
  it("an entry is a snapshot without the real item's id (R23)", () => {
    expect(entry().item._id).toBeUndefined();
    expect(entryProblem(entry())).toBeNull();
  });
  it("broken entries are reported, not silently dropped (R27)", () => {
    const r = readDrops({ schemaVersion: DROPS_VERSION, entries: [entry(), { id: "bad" }] });
    expect(r.entries).toHaveLength(1);
    expect(r.problems[0]).toMatch(/entry 2/);
    expect(readDrops(undefined)).toEqual({ entries: [], problems: [] });
  });
  it("all-zero weights cannot be used (R24)", () => {
    expect(entryProblem(entry({ weights: { on: true, list: [0] } }))).toMatch(/zero/);
    expect(entryProblem(entry({ weights: { on: false, list: [0] } }))).toBeNull();
  });
  it("widening the range keeps the odds and gives new quantities a usable weight (R40)", () => {
    const e = { ...entry({ min: 1, max: 2, weights: { on: true, list: [3, 1] } }) };
    const w = withRange(e, 1, 4);
    expect(w.weights.list).toEqual([3, 1, 2, 2]);
    expect(withRange(e, 2, 2).weights.list).toEqual([1]);
    expect(withRange(e, 9, 3)).toMatchObject({ min: 9, max: 9 });
  });
  it("presets and the live readout (R24)", () => {
    expect(presetWeights(1, 3, "lower")).toEqual([3, 2, 1]);
    expect(presetWeights(1, 3, "higher")).toEqual([1, 2, 3]);
    expect(presetWeights(1, 3, "minimum")).toEqual([1, 0, 0]);
    expect(quantityOdds({ ...entry({ min: 1, max: 2 }), weights: { on: true, list: [3, 1] } }).map((q) => q.pct)).toEqual([75, 25]);
  });
  it("zero chance never drops; 100 % with valid weights always drops within range (I9)", () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: 100 }), fc.integer({ min: 0, max: 20 }), fc.double({ min: 0, max: 0.9999, noNaN: true }), fc.double({ min: 0, max: 0.9999, noNaN: true }), (min, extra, a, b) => {
      const max = Math.min(100, min + extra);
      const base = withRange(entry(), min, max);
      expect(rollEntry({ ...base, chance: 0 }, seq(a, b))).toBe(0);
      const q = rollEntry({ ...base, chance: 100 }, seq(a, b));
      expect(q).toBeGreaterThanOrEqual(min);
      expect(q).toBeLessThanOrEqual(max);
    }));
  });
  it("an invalid random value counts as no drop (R17)", () => {
    expect(rollEntry(entry(), () => NaN)).toBe(0);
    expect(rollEntry(entry(), () => 1)).toBe(0);
  });
  it("custom weights pick the weighted quantity", () => {
    const e = { ...withRange(entry(), 1, 3), weights: { on: true, list: [0, 0, 5] } };
    expect(rollEntry(e, seq(0, 0))).toBe(3);
  });
  it("the kill roll splits corpse and ground with stable ids (R18)", () => {
    const k = makeKill([entry(), entry({ id: "e2", dest: "ground" }), entry({ id: "e3", chance: 0 })], { rand: seq(0.5), at: 1, by: "gm", receipt: (i) => `T1r${i}` });
    expect(k.rolls.map((r) => r.entryId)).toEqual(["e1", "e2"]);
    expect(Object.keys(k.corpse)).toEqual(["T1r0"]);
    expect(groundDrops(k, "T1")).toEqual([{ id: "kill_T1_1", item: k.rolls[1].item, qty: 1 }]);
    expect(killState(null)).toBe("kill");
    expect(killState(k)).toBe("retry");
    expect(killState({ ...k, done: { defeated: true, ground: true, look: true } })).toBe("loot");
  });
});

function world({ hp = 0, carried = false, npcItems = [] } = {}) {
  const flags = {};
  const token = { id: "T1", x: 0, y: 0, width: 1, height: 1, hidden: false, texture: {}, _source: { flags: { buxaframework: flags } }, parent: { id: "S1" } };
  const npc = { type: "npc", name: "Wolf", system: { attributes: { hp: { value: hp, max: 10 } } }, _source: { flags: { buxaframework: { drops: { schemaVersion: DROPS_VERSION, entries: [entry(), entry({ id: "e2", dest: "ground" })] } } } }, toggleStatusEffect: vi.fn(async () => {}) };
  npc.items = { get: (id) => npcItems.find((i) => i.id === id) };
  token.actor = npc;
  const hero = { id: "H", uuid: "Actor.H", name: "Hero", documentName: "Actor", items: [], testUserPermission: () => true };
  const heroToken = { id: "HT", x: 100, y: 0, width: 1, height: 1, hidden: false };
  const scene = { id: "S1", tokens: { get: (id) => (id === "T1" ? token : null) } };
  let lootState = { items: {} };
  const fail = { flagOnce: null, receive: false };
  const combatant = { isDefeated: false, update: vi.fn(async () => { combatant.isDefeated = true; }) };
  const gateway = {
    updateFlag: vi.fn(async (doc, key, produce, { context }) => {
      if (fail.flagOnce === context.action) { fail.flagOnce = null; return { ok: false, reason: "error" }; }
      // A preUpdate hook cancelled it: the gateway says ok, nothing saved, the value as it was.
      if (fail.cancelOnce === context.action) { fail.cancelOnce = null; return { ok: true, changed: false, cancelled: true, value: doc._source.flags.buxaframework[key] }; }
      const value = { ...produce(structuredClone(doc._source.flags.buxaframework[key])), rev: 1 };
      doc._source.flags.buxaframework[key] = value;
      return { ok: true, value };
    }),
    update: vi.fn(async (doc, changes) => { Object.assign(doc.texture, changes.texture); return { ok: true }; })
  };
  const handlers = new Map();
  const users = { gm: { id: "gm", isGM: true }, p: { id: "p", isGM: false, character: { id: "H" } } };
  const inventory = { itemsOf: () => npcItems.map((i) => ({ id: i.id, storage: i.storage === true })), receive: vi.fn(async (actor, data) => { if (fail.receive) return { ok: false, reason: "full" }; const it = { id: `i${actor.items.length}`, _source: data }; actor.items.push(it); return { ok: true, id: it.id }; }) };
  const loot = { internals: { tokenCenter: (t, g) => ({ x: t.x + g.size / 2, y: t.y + g.size / 2 }), writeLoot: vi.fn(async (_s, produce) => { lootState = produce(lootState); }) } };
  const svc = createKill({
    gateway, inventory, loot, getRules: () => ({ lootDistance: 10 }),
    authority: { register: (op, fn) => handlers.set(op, fn), request: async (op, payload) => { try { return { ok: true, result: await handlers.get(op)({ payload, senderId: world.sender }) }; } catch (e) { if (e instanceof AuthorityRejection) return { ok: false, error: "rejected", message: e.message }; throw e; } } },
    foundry: { scene: () => scene, actor: async () => hero, user: (id) => users[id], tokensOf: () => [heroToken], grid: () => ({ size: 100, distance: 5, rect: { x: 0, y: 0, width: 2000, height: 2000 } }), combatantsOf: () => [combatant], defeatedStatus: "dead" },
    rand: seq(0.5), now: () => 7, logger: { warn: vi.fn(), error: vi.fn() }, dropCarried: () => carried
  });
  svc.register();
  const world = { svc, token, npc, hero, heroToken, scene, fail, inventory, combatant, gateway, sender: "gm", loot: () => lootState };
  return world;
}

describe("kill: service (M10-2)", () => {
  it("rolls first, then defeated, ground drops and the grey corpse (R16, R19)", async () => {
    const w = world();
    const r = await w.svc.kill({ sceneId: "S1", tokenId: "T1" });
    expect(r).toEqual({ ok: true, state: "loot", corpse: 1, ground: 1 });
    expect(w.combatant.update).toHaveBeenCalledWith({ defeated: true, "flags.buxaframework.autoDefeated": false });
    expect(w.npc.toggleStatusEffect).toHaveBeenCalledWith("dead", { overlay: true, active: true });
    expect(Object.keys(w.loot().items)).toEqual(["kill_T1_1"]);
    expect(w.token.texture.tint).toBe(CORPSE_TINT);
    expect(w.gateway.updateFlag.mock.calls[0][3].context.action).toBe("kill-roll");
  });
  it("a kill write a preUpdate hook cancelled is a failure, not a step done", async () => {
    const w = world();
    w.fail.cancelOnce = "kill-roll";
    expect(await w.svc.kill({ sceneId: "S1", tokenId: "T1" })).toMatchObject({ ok: false });
    expect(w.combatant.update).not.toHaveBeenCalled();
    w.fail.cancelOnce = "kill-ground";
    expect((await w.svc.kill({ sceneId: "S1", tokenId: "T1" })).ok).toBe(false);
    expect(w.token._source.flags.buxaframework.kill.done.ground).not.toBe(true);
  });
  it("a retry continues where it stopped and never rolls again (I2)", async () => {
    const w = world();
    w.fail.flagOnce = "kill-ground";
    expect((await w.svc.kill({ sceneId: "S1", tokenId: "T1" })).ok).toBe(false);
    expect(w.svc.state(w.token)).toBe("retry");
    const rolls = w.token._source.flags.buxaframework.kill.rolls;
    const r = await w.svc.kill({ sceneId: "S1", tokenId: "T1" });
    expect(r.state).toBe("loot");
    expect(w.token._source.flags.buxaframework.kill.rolls).toEqual(rolls);
    expect(Object.keys(w.loot().items)).toEqual(["kill_T1_1"]);
    expect(w.combatant.update).toHaveBeenCalledTimes(1);
  });
  it("a retry after a failed 'ground done' mark does not put back a drop already picked up", async () => {
    const w = world();
    w.fail.flagOnce = "kill-ground";
    expect((await w.svc.kill({ sceneId: "S1", tokenId: "T1" })).ok).toBe(false);
    delete w.loot().items.kill_T1_1; // a player picked it up
    expect((await w.svc.kill({ sceneId: "S1", tokenId: "T1" })).state).toBe("loot");
    expect(w.loot().items).toEqual({});
  });
  it("players cannot kill; a living NPC needs the GM to insist (R14, R37)", async () => {
    const w = world({ hp: 4 });
    expect(await w.svc.kill({ sceneId: "S1", tokenId: "T1" })).toEqual({ ok: false, reason: "not-down" });
    expect((await w.svc.kill({ sceneId: "S1", tokenId: "T1", force: true })).ok).toBe(true);
    w.sender = "p";
    expect(await w.svc.kill({ sceneId: "S1", tokenId: "T1" })).toEqual({ ok: false, reason: "not-allowed" });
  });
  it("a corpse item reaches a character exactly once, even after a failed bookkeeping write (R21, I3)", async () => {
    const w = world();
    await w.svc.kill({ sceneId: "S1", tokenId: "T1" });
    const [{ receipt }] = w.svc.corpse(w.token);
    w.sender = "p";
    w.fail.flagOnce = "corpse-take";
    expect((await w.svc.take({ sceneId: "S1", tokenId: "T1", receipt, actorUuid: "Actor.H" })).ok).toBe(false);
    expect(w.hero.items).toHaveLength(1);
    const again = await w.svc.take({ sceneId: "S1", tokenId: "T1", receipt, actorUuid: "Actor.H" });
    expect(again).toMatchObject({ ok: true, name: "Fang", quantity: 1 });
    expect(w.hero.items).toHaveLength(1);
    expect(w.svc.corpse(w.token)).toHaveLength(0);
    w.hero.items.length = 0;
    expect(await w.svc.take({ sceneId: "S1", tokenId: "T1", receipt, actorUuid: "Actor.H" })).toEqual({ ok: false, reason: "taken" });
  });
  it("a duplicated scene's corpse (same token id) still hands out its own item", async () => {
    const w = world();
    await w.svc.kill({ sceneId: "S1", tokenId: "T1" });
    let [{ receipt }] = w.svc.corpse(w.token);
    expect((await w.svc.take({ sceneId: "S1", tokenId: "T1", receipt, actorUuid: "Actor.H" })).ok).toBe(true);
    w.scene.id = "S2";
    delete w.token._source.flags.buxaframework.kill;
    await w.svc.kill({ sceneId: "S2", tokenId: "T1" });
    [{ receipt }] = w.svc.corpse(w.token);
    expect((await w.svc.take({ sceneId: "S2", tokenId: "T1", receipt, actorUuid: "Actor.H" })).ok).toBe(true);
    expect(w.hero.items).toHaveLength(2);
  });
  it("players loot only with their own character within the pickup distance (R20)", async () => {
    const w = world();
    await w.svc.kill({ sceneId: "S1", tokenId: "T1" });
    const [{ receipt }] = w.svc.corpse(w.token);
    w.sender = "p";
    w.heroToken.x = 1000;
    expect(await w.svc.take({ sceneId: "S1", tokenId: "T1", receipt, actorUuid: "Actor.H" })).toEqual({ ok: false, reason: "too-far" });
    w.heroToken.x = 100;
    w.hero.id = "other";
    expect(await w.svc.take({ sceneId: "S1", tokenId: "T1", receipt, actorUuid: "Actor.H" })).toEqual({ ok: false, reason: "not-your-character" });
    // 2026-12-05: a player character they own but were never assigned still loots.
    w.hero.type = "character";
    expect((await w.svc.take({ sceneId: "S1", tokenId: "T1", receipt, actorUuid: "Actor.H" })).ok).toBe(true);
  });
  it("drop table saves refuse a bad entry by id (R25)", async () => {
    const w = world();
    expect(await w.svc.setDrops(w.npc, [entry({ id: "z", chance: 300 })], { isGM: true })).toMatchObject({ ok: false, reason: "bad-entry", entryId: "z" });
    expect(await w.svc.setDrops(w.npc, [entry(), entry({ id: "b" })], { isGM: true, capacity: 1 })).toEqual({ ok: false, reason: "full" });
    expect(await w.svc.setDrops(w.npc, [entry()], { isGM: true })).toEqual({ ok: true });
    expect(corpseLeft(null)).toEqual([]);
  });
});

describe("kill: races and hidden corpses (bug hunt 2026-11-13)", () => {
  it("two kills at once roll once; two takes of one item deliver once", async () => {
    const w = world();
    const [a, b] = await Promise.all([w.svc.kill({ sceneId: "S1", tokenId: "T1" }), w.svc.kill({ sceneId: "S1", tokenId: "T1" })]);
    expect(a.ok && b.ok).toBe(true);
    expect(w.gateway.updateFlag.mock.calls.filter((c) => c[3].context.action === "kill-roll")).toHaveLength(1);
    const [{ receipt }] = w.svc.corpse(w.token);
    w.sender = "p";
    const takes = await Promise.all([w.svc.take({ sceneId: "S1", tokenId: "T1", receipt, actorUuid: "Actor.H" }), w.svc.take({ sceneId: "S1", tokenId: "T1", receipt, actorUuid: "Actor.H" })]);
    expect(takes.filter((t) => t.ok)).toHaveLength(2);
    expect(w.hero.items).toHaveLength(1);
  });
  it("players cannot loot a hidden corpse", async () => {
    const w = world();
    await w.svc.kill({ sceneId: "S1", tokenId: "T1" });
    const [{ receipt }] = w.svc.corpse(w.token);
    w.token.hidden = true;
    w.sender = "p";
    expect(await w.svc.take({ sceneId: "S1", tokenId: "T1", receipt, actorUuid: "Actor.H" })).toEqual({ ok: false, reason: "gone" });
  });
});

describe("kill: what the NPC carries goes on the corpse (owner 2026-11-14)", () => {
  const thing = (id, system, more = {}) => ({ id, storage: false, ...more, _source: { system }, toObject: () => ({ _id: id, name: id, type: "weapon", system: structuredClone(system), flags: { buxaframework: { receipt: "old" } } }) });
  it("copies things only (not features or bags), taken off, without an old receipt", () => {
    const l = carriedLoot([{ id: "a", data: { _id: "a", name: "Axe", system: { quantity: 1, equipped: true }, flags: { buxaframework: { receipt: "x" } } }, qty: 1 }, { id: "b", data: null, qty: 1 }, { id: "c", data: { name: "Gold" }, qty: 0 }]);
    expect(l).toEqual([{ entryId: "carried:a", qty: 1, dest: "corpse", item: { name: "Axe", system: { quantity: 1, equipped: false }, flags: { buxaframework: {} } } }]);
  });
  it("on KILL the corpse holds the table roll and the inventory; the NPC keeps its own items; off: table only", async () => {
    const items = [thing("sword", { quantity: 1, equipped: true }), thing("coins", { quantity: 12 }), thing("bite", { activation: {} }), thing("bag", { quantity: 1 }, { storage: true })];
    const w = world({ carried: true, npcItems: items });
    await w.svc.kill({ sceneId: "S1", tokenId: "T1" });
    const left = w.svc.corpse(w.token);
    expect(left).toHaveLength(3);
    expect(left.slice(1).map((c) => [c.item.name, c.qty])).toEqual([["sword", 1], ["coins", 12]]);
    expect(left.find((c) => c.item.name === "sword").item.system.equipped).toBe(false);
    const off = world({ carried: false, npcItems: items });
    await off.svc.kill({ sceneId: "S1", tokenId: "T1" });
    expect(off.svc.corpse(off.token)).toHaveLength(1);
  });
});
