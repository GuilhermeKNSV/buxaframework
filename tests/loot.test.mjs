import { describe, it, expect } from "vitest";
import { createWriteGateway } from "../src/services/write-gateway.mjs";
import { createLoot } from "../src/services/loot.mjs";
import { lootVerdict, bracketRects } from "../src/core/loot/drag-verdict.mjs";
import { AuthorityRejection } from "../src/services/authority.mjs";
import { readLoot, makeRecord, distanceUnits, clampInside, quickDropPoint, publicView, defaultLootRules } from "../src/core/loot/records.mjs";
import { makeDoc, silentLogger, ForcedDeletion } from "./stubs.mjs";

const M = "buxaframework";

describe("loot records (pure)", () => {
  it("damaged scene data fails closed; missing reads as empty (R8)", () => {
    expect(readLoot({ schemaVersion: 1, rev: 0, items: { a: { id: "b" } } }).problem).toBe("malformed");
    expect(readLoot(undefined).problem).toBeNull();
  });
  it("records keep the artwork inside the scene and centre on the drop point (R12)", () => {
    const p = clampInside({ x: 5, y: 5 }, 100, { x: 0, y: 0, width: 1000, height: 1000 });
    expect(p).toEqual({ x: 50, y: 50 });
    const r = makeRecord({ id: "r", data: { name: "Gem", system: { equipped: true }, flags: {} }, quantity: 2, point: { x: 200, y: 200 }, size: 100, at: 1 });
    expect(r).toMatchObject({ x: 150, y: 150, quantity: 2, rarity: "common" });
    expect(r.data.system.equipped).toBe(false);
  });
  it("distance treats missing coordinates as infinitely far (R10)", () => {
    expect(distanceUnits({ x: 0, y: 0 }, { x: 200, y: 0 }, 100, 5)).toBe(10);
    expect(distanceUnits({ x: "a", y: 0 }, { x: 0, y: 0 }, 100, 5)).toBe(Infinity);
  });
  it("quick drop picks a fixed free spot next to the token (R28)", () => {
    const rect = { x: 0, y: 0, width: 1000, height: 1000 };
    expect(quickDropPoint({ x: 500, y: 500 }, 100, rect)).toEqual({ x: 600, y: 500 });
    expect(quickDropPoint({ x: 500, y: 500 }, 100, rect, [{ x: 600, y: 500 }])).toEqual({ x: 500, y: 600 });
  });
  it("players only see name, art, rarity, quantity and place (R21)", () => {
    const r = makeRecord({ id: "r", data: { name: "Gem", flags: { [M]: { item: { rarity: "epic", secret: "x" } } } }, quantity: 1, point: { x: 0, y: 0 }, size: 10, at: 1 });
    expect(Object.keys(publicView(r)).sort()).toEqual(["art", "bag", "id", "img", "invisible", "locked", "look", "name", "plain", "quantity", "quiet", "rarity", "rot", "shape", "size", "stack", "x", "y"]);
  });
});

function world({ gm = false, near = true, rules = defaultLootRules() } = {}) {
  const logger = silentLogger();
  const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger });
  const scene = makeDoc({ flags: {} }, { uuid: "Scene.s" });
  scene.id = "s";
  const user = { id: "u", isGM: gm };
  const bag = new Map([["i1", { id: "i1", quantity: 3, uuid: "Actor.a.Item.i1", toObject: () => ({ name: "Potion", img: "p.webp", system: { quantity: 3 }, flags: {} }) }]]);
  const actor = { uuid: "Actor.a", name: "Aria", items: { get: (id) => bag.get(id) }, testUserPermission: () => true, deleteEmbeddedDocuments: async () => {} };
  const received = [];
  const inventory = {
    itemsOf: () => [...bag.values()].map((i) => ({ id: i.id, quantity: i.quantity })),
    takeOut: async (_a, id, q) => { const i = bag.get(id); const data = { ...i.toObject(), system: { quantity: q } }; i.quantity -= q; if (!i.quantity) bag.delete(id); return { ok: true, data, restore: async () => {} }; },
    receive: async (_a, data, opts) => { received.push({ ...data, opts }); return { ok: true, id: "new", overflow: false }; }
  };
  const token = { x: near ? 400 : 4000, y: 400, width: 1, height: 1 };
  const created = [];
  const F = { scene: () => scene, actor: async () => actor, user: () => user, tokensOf: () => [token], grid: () => ({ size: 100, distance: 5, rect: { x: 0, y: 0, width: 5000, height: 1000 } }),
    createWorldItem: async (data) => { const it = { id: `w${created.length}`, data }; created.push(it); return it; },
    deleteWorldItem: async (it) => { created.splice(created.indexOf(it), 1); },
    canCreateItems: (u) => u.isGM };
  let n = 0;
  const loot = createLoot({ gateway, authority: { register() {}, request() {} }, inventory, getRules: () => rules, foundry: F, newId: () => `r${++n}`, logger });
  return { loot, scene, bag, received, created, user, F };
}

describe("loot service (GM side)", () => {
  it("the GM makes items invisible or locked; players cannot take a locked item (owner 2026-11-29)", async () => {
    const { loot, scene, user } = world();
    await loot.handlers.handleDrop({ payload: { sceneId: "s", actorUuid: "Actor.a", itemId: "i1", quantity: 3, point: { x: 500, y: 450 } }, senderId: "u" });
    await expect(loot.handlers.handleMark({ payload: { sceneId: "s", recordIds: ["r1"], field: "locked", value: true }, senderId: "u" })).rejects.toThrow(AuthorityRejection);
    user.isGM = true;
    await expect(loot.handlers.handleMark({ payload: { sceneId: "s", recordIds: ["r1"], field: "name", value: true }, senderId: "u" })).rejects.toThrow(AuthorityRejection);
    await loot.handlers.handleMark({ payload: { sceneId: "s", recordIds: ["r1"], field: "locked", value: true }, senderId: "u" });
    await loot.handlers.handleMark({ payload: { sceneId: "s", recordIds: ["r1"], field: "invisible", value: true }, senderId: "u" });
    const rec = scene._source.flags[M].loot.items.r1;
    expect(publicView(rec)).toMatchObject({ invisible: true, locked: true });
    user.isGM = false;
    await expect(loot.handlers.handlePickup({ payload: { sceneId: "s", actorUuid: "Actor.a", recordId: "r1" }, senderId: "u" })).rejects.toThrow(AuthorityRejection);
    user.isGM = true;
    await loot.handlers.handleMark({ payload: { sceneId: "s", recordIds: ["r1"], field: "locked", value: false }, senderId: "u" });
    user.isGM = false;
    await expect(loot.handlers.handlePickup({ payload: { sceneId: "s", actorUuid: "Actor.a", recordId: "r1", quantity: 1 }, senderId: "u" })).resolves.toMatchObject({ quantity: 1 });
  });
  it("drop takes the item out (a bag packs its contents), then writes the scene record (R14)", async () => {
    const { loot, scene, bag } = world();
    const res = await loot.handlers.handleDrop({ payload: { sceneId: "s", actorUuid: "Actor.a", itemId: "i1", quantity: 2, point: { x: 500, y: 450 } }, senderId: "u" });
    expect(res.recordId).toBe("r1");
    expect(scene._source.flags[M].loot.items.r1).toMatchObject({ quantity: 2, name: "Potion" });
    expect(bag.get("i1").quantity).toBe(1);
  });
  it("pickup checks distance for players and leaves the rest on the ground", async () => {
    const { loot, scene, received } = world();
    await loot.handlers.handleDrop({ payload: { sceneId: "s", actorUuid: "Actor.a", itemId: "i1", quantity: 3, point: { x: 500, y: 450 } }, senderId: "u" });
    const r = await loot.handlers.handlePickup({ payload: { sceneId: "s", actorUuid: "Actor.a", recordId: "r1", quantity: 1 }, senderId: "u" });
    expect(r).toMatchObject({ quantity: 1, name: "Potion" });
    expect(received[0].system.quantity).toBe(1);
    expect(scene._source.flags[M].loot.items.r1.quantity).toBe(2);
    const far = world({ near: false });
    await far.loot.handlers.handleDrop({ payload: { sceneId: "s", actorUuid: "Actor.a", itemId: "i1", point: { x: 500, y: 450 } }, senderId: "u" });
    await expect(far.loot.handlers.handlePickup({ payload: { sceneId: "s", actorUuid: "Actor.a", recordId: "r1" }, senderId: "u" })).rejects.toThrow(AuthorityRejection);
  });
  it("a drag onto the sheet picks up into the cell it was released over (R40)", async () => {
    const { loot, received } = world();
    await loot.handlers.handleDrop({ payload: { sceneId: "s", actorUuid: "Actor.a", itemId: "i1", point: { x: 500, y: 450 } }, senderId: "u" });
    await loot.handlers.handlePickup({ payload: { sceneId: "s", actorUuid: "Actor.a", recordId: "r1", prefer: { x: 3, y: 1 } }, senderId: "u" });
    expect(received[0].opts.prefer).toEqual({ x: 3, y: 1 });
  });
  it("ignores a malformed preferred cell", async () => {
    const { loot, received } = world();
    await loot.handlers.handleDrop({ payload: { sceneId: "s", actorUuid: "Actor.a", itemId: "i1", point: { x: 500, y: 450 } }, senderId: "u" });
    await loot.handlers.handlePickup({ payload: { sceneId: "s", actorUuid: "Actor.a", recordId: "r1", prefer: { x: -1, y: "a" } }, senderId: "u" });
    expect(received[0].opts.prefer).toBeNull();
  });
  it("a ground item dropped on the Items sidebar becomes a world item and leaves the scene (GM)", async () => {
    const { loot, scene, created } = world({ gm: true });
    await loot.handlers.handleDrop({ payload: { sceneId: "s", actorUuid: "Actor.a", itemId: "i1", quantity: 2, point: { x: 500, y: 450 } }, senderId: "u" });
    const r = await loot.handlers.handleToWorld({ payload: { sceneId: "s", recordId: "r1" }, senderId: "u" });
    expect(r).toMatchObject({ name: "Potion", quantity: 2 });
    expect(created[0].data.system.quantity).toBe(2);
    expect(scene._source.flags[M].loot.items.r1).toBeUndefined();
  });
  it("to the Items sidebar: a rollback with no deleteWorldItem keeps the real error (no TypeError)", async () => {
    const { loot, scene, F } = world({ gm: true });
    await loot.handlers.handleDrop({ payload: { sceneId: "s", actorUuid: "Actor.a", itemId: "i1", quantity: 2, point: { x: 500, y: 450 } }, senderId: "u" });
    delete F.deleteWorldItem;
    scene.update = async () => undefined; // a preUpdate hook cancels the scene write
    await expect(loot.handlers.handleToWorld({ payload: { sceneId: "s", recordId: "r1" }, senderId: "u" })).rejects.toThrow("write-failed");
    expect(scene._source.flags[M].loot.items.r1).toBeDefined();
  });
  it("players cannot send ground items to the Items sidebar", async () => {
    const { loot, created } = world();
    await loot.handlers.handleDrop({ payload: { sceneId: "s", actorUuid: "Actor.a", itemId: "i1", point: { x: 500, y: 450 } }, senderId: "u" });
    await expect(loot.handlers.handleToWorld({ payload: { sceneId: "s", recordId: "r1" }, senderId: "u" })).rejects.toThrow("not-allowed");
    expect(created).toHaveLength(0);
  });
  it("looting off refuses players, not the GM (R53)", async () => {
    const rules = { ...defaultLootRules(), looting: false };
    const p = world({ rules });
    await p.loot.handlers.handleDrop({ payload: { sceneId: "s", actorUuid: "Actor.a", itemId: "i1", point: { x: 500, y: 450 } }, senderId: "u" });
    await expect(p.loot.handlers.handlePickup({ payload: { sceneId: "s", actorUuid: "Actor.a", recordId: "r1" }, senderId: "u" })).rejects.toThrow("looting-off");
  });
  it("drop range applies to players when on (R52)", async () => {
    const rules = { ...defaultLootRules(), dropRange: { enabled: true, distance: 10, outline: true } };
    const { loot } = world({ rules });
    await expect(loot.handlers.handleDrop({ payload: { sceneId: "s", actorUuid: "Actor.a", itemId: "i1", point: { x: 2000, y: 450 } }, senderId: "u" })).rejects.toThrow("too-far");
  });
});

describe("loot beam rules (design m4/BeamOptions A)", () => {
  it("defaults to the pillar shown only on right-click, 6 squares, names while held", async () => {
    const { defaultLootRules } = await import("../src/core/loot/records.mjs");
    const d = defaultLootRules();
    expect([d.look, d.beamFrom, d.beamHeight, d.names]).toEqual(["pillar", "none", 6, "held"]);
  });
  it("reads the looks saved by earlier builds", async () => {
    const { normalizeLootRules } = await import("../src/core/loot/records.mjs");
    expect(normalizeLootRules({ look: "beam" }).value.look).toBe("pillar");
    expect(normalizeLootRules({ look: "shadow" }).value.look).toBe("off");
  });
  it("rejects bad beam settings", async () => {
    const { normalizeLootRules } = await import("../src/core/loot/records.mjs");
    expect(normalizeLootRules({ beamFrom: "nope", beamHeight: 0, names: "x" }).errors).toHaveLength(3);
  });
});

describe("GM drawer tools (board 35)", () => {
  const drop = async (w) => (await w.loot.handlers.handleDrop({ payload: { sceneId: "s", actorUuid: "Actor.a", itemId: "i1", quantity: 1, point: { x: 500, y: 450 } }, senderId: "u" })).recordId;
  it("quiet, map size and clear are GM only", async () => {
    const w = world();
    const id = await drop(w);
    await expect(w.loot.handlers.handleQuiet({ payload: { sceneId: "s", recordIds: [id], quiet: true }, senderId: "u" })).rejects.toThrow("not-allowed");
    const gm = world({ gm: true });
    const gid = await drop(gm);
    await gm.loot.handlers.handleQuiet({ payload: { sceneId: "s", recordIds: [gid], quiet: true }, senderId: "u" });
    expect(gm.scene._source.flags[M].loot.items[gid].quiet).toBe(true);
    await gm.loot.handlers.handleClear({ payload: { sceneId: "s", recordIds: [gid] }, senderId: "u" });
    expect(gm.scene._source.flags[M].loot.items[gid]).toBeUndefined();
  });
});


import { diagnoseLoot } from "../src/core/loot/diagnose.mjs";
describe("scene check (R59)", () => {
  it("finds items outside the scene, without a picture, empty or on the same spot; damaged data", () => {
    const rec = (id, x, y, extra = {}) => ({ id, x, y, size: 100, quantity: 1, name: id, img: "a.webp", data: {}, rot: 0, rarity: "common", ...extra });
    const stored = { schemaVersion: 1, rev: 1, items: { a: rec("a", 0, 0), b: rec("b", 0, 0), c: rec("c", 9000, 0), d: rec("d", 500, 500, { img: "" }), e: rec("e", 800, 800, { quantity: 0 }) } };
    const r = diagnoseLoot(stored, { x: 0, y: 0, width: 2000, height: 2000 }, 100);
    expect(r.total).toBe(5);
    const kinds = (id) => r.problems.filter((p) => p.id === id).map((p) => p.kind);
    expect(kinds("a")).toEqual(["stacked"]);
    expect(kinds("c")).toEqual(["outside"]);
    expect(kinds("d")).toEqual(["no-image"]);
    expect(kinds("e")).toEqual(["empty"]);
    expect(diagnoseLoot({ schemaVersion: 1, rev: 0, items: { x: { id: "y" } } }, null, 100).problems[0].kind).toBe("damaged");
  });
});

describe("loot drag verdict (board 47 A)", () => {
  const base = { isGM: false, owner: true, looting: true, distance: 5, lootDistance: 10, fits: true, units: "ft" };
  it("yes for your own character in reach; a full inventory is still a yes", () => {
    expect(lootVerdict(base)).toEqual({ ok: true, reason: null, room: "fits" });
    expect(lootVerdict({ ...base, fits: false })).toMatchObject({ ok: true, room: "full" });
  });
  it("no, and why: not yours, looting off, too far (with the numbers); the GM is never too far", () => {
    expect(lootVerdict({ ...base, owner: false }).reason).toBe("not-yours");
    expect(lootVerdict({ ...base, looting: false }).reason).toBe("looting-off");
    expect(lootVerdict({ ...base, distance: 34.6 })).toMatchObject({ ok: false, reason: "too-far", far: { at: 35, max: 10, units: "ft" } });
    expect(lootVerdict({ ...base, isGM: true, distance: 500, looting: false }).ok).toBe(true);
  });
  it("eight bracket bars hug the token's square", () => {
    const r = bracketRects(100, 100, 100, 100, { pad: 6, len: 20, thick: 4 });
    expect(r).toHaveLength(8);
    expect(Math.min(...r.map((q) => q.x))).toBe(94);
    expect(Math.max(...r.map((q) => q.x + q.w))).toBe(206);
  });
});
