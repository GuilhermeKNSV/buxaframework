import { describe, it, expect, vi } from "vitest";
import fc from "fast-check";
import { encounterName, canJoin, startBlock, reorderUpdates, placementSpot, crText } from "../src/core/combat/encounter.mjs";
import { createEncounter } from "../src/services/encounter.mjs";
import { buildPaneView } from "../src/ui/combat/pane-context.mjs";

describe("encounters: core (M10-4)", () => {
  it("names new encounters Combat N with the first free N (R31)", () => {
    expect(encounterName([])).toBe("Combat 1");
    expect(encounterName(["Combat 1", "Combat 3", "Ambush"])).toBe("Combat 2");
  });
  it("a character joins once, an NPC many times, a token once (R3, I4)", () => {
    const list = [{ actorId: "pc", tokenId: "t1" }, { actorId: "gob", tokenId: null }];
    expect(canJoin(list, { actorId: "pc", isPC: true })).toBe("already");
    expect(canJoin(list, { actorId: "gob", isPC: false })).toBeNull();
    expect(canJoin(list, { actorId: "x", isPC: false, tokenId: "t1" })).toBe("already");
  });
  it("Start waits for placement and the right scene (R6, R30)", () => {
    expect(startBlock({ count: 0, unplaced: 0, sameScene: true })).toBe("empty");
    expect(startBlock({ count: 2, unplaced: 1, sameScene: true })).toBe("unplaced");
    expect(startBlock({ count: 2, unplaced: 0, sameScene: false })).toBe("other-scene");
    expect(startBlock({ count: 2, unplaced: 0, sameScene: true })).toBeNull();
  });
  it("a drag reorder never leaves two combatants on the same initiative (R7)", () => {
    fc.assert(fc.property(fc.array(fc.integer({ min: 0, max: 5 }), { minLength: 2, maxLength: 8 }), fc.nat(), fc.nat(), (inis, a, b) => {
      const order = inis.sort((x, y) => y - x).map((v, i) => ({ id: `c${i}`, initiative: v }));
      const id = order[a % order.length].id;
      const to = b % order.length;
      const ups = new Map(reorderUpdates(order, id, to).map((u) => [u.id, u.initiative]));
      const after = order.map((c) => ({ id: c.id, initiative: ups.get(c.id) ?? c.initiative }));
      const moved = after.find((c) => c.id === id).initiative;
      return after.filter((c) => c.initiative === moved).length === 1;
    }));
    expect(reorderUpdates([{ id: "a", initiative: 20 }, { id: "b", initiative: 10 }, { id: "c", initiative: 5 }], "c", 1)).toEqual([{ id: "c", initiative: 15 }]);
  });
  it("placement snaps, stays inside the scene and off other tokens (R4)", () => {
    const grid = { size: 100 };
    const rect = { x: 0, y: 0, width: 1000, height: 1000 };
    expect(placementSpot({ x: 250, y: 260 }, { w: 1, h: 1 }, grid, rect)).toEqual({ x: 200, y: 200 });
    expect(placementSpot({ x: 250, y: 260 }, { w: 1, h: 1 }, grid, rect, [{ x: 200, y: 200, w: 100, h: 100 }])).toBeNull();
    expect(placementSpot({ x: 980, y: 500 }, { w: 2, h: 2 }, grid, rect)).toBeNull();
    expect(placementSpot({ x: 300, y: 300 }, { w: 2, h: 2 }, grid, rect)).toEqual({ x: 200, y: 200 });
  });
  it("CR reads like dnd5e", () => {
    expect(crText(0.125)).toBe("1/8");
    expect(crText(0.25)).toBe("1/4");
    expect(crText(3)).toBe("3");
    expect(crText(undefined)).toBe("");
  });
});

function world() {
  const tokens = [];
  let n = 0;
  const scene = { id: "S1", tokens: { find: (f) => tokens.find(f), filter: (f) => tokens.filter(f), map: (f) => tokens.map(f) } };
  const combatants = [];
  const combat = {
    id: "C1", scene, delete: vi.fn(async () => {}),
    combatants: { contents: combatants, get: (id) => combatants.find((c) => c.id === id) },
    createEmbeddedDocuments: vi.fn(async (_t, data) => data.map((d) => { const c = { id: `cb${++n}`, ...d, update: vi.fn(async (u) => Object.assign(c, u)) }; combatants.push(c); return c; })),
    updateEmbeddedDocuments: vi.fn(async () => {})
  };
  const fail = { combatant: false };
  const docs = {
    createCombat: vi.fn(async (d) => d), sceneOf: () => scene,
    tokenData: async (actor, data) => ({ actorId: actor.id, ...data }),
    createTokens: vi.fn(async (_s, data) => data.map((d) => { const t = { id: `tk${++n}`, width: 1, height: 1, ...d }; tokens.push(t); return t; })),
    deleteTokens: vi.fn(async (_s, ids) => { for (const id of ids) tokens.splice(tokens.findIndex((t) => t.id === id), 1); })
  };
  const svc = createEncounter({ docs, defeatedStatus: "dead", logger: { error: vi.fn() } });
  return { svc, combat, combatants, tokens, docs, fail, scene };
}

describe("encounters: service (M10-4)", () => {
  const pc = { id: "pc", type: "character" };
  const gob = { id: "gob", type: "npc", prototypeToken: { width: 1, height: 1 } };
  it("a character joins with its token on the scene; an NPC joins unplaced and hidden (R2, R30)", async () => {
    const w = world();
    w.tokens.push({ id: "pcTok", actorId: "pc", actorLink: true, hidden: false, x: 0, y: 0, width: 1, height: 1 });
    expect(await w.svc.addActor(w.combat, pc)).toEqual({ ok: true, placed: true });
    expect(w.combatants[0]).toMatchObject({ tokenId: "pcTok", sceneId: "S1" });
    expect(await w.svc.addActor(w.combat, pc)).toEqual({ ok: false, reason: "already" });
    expect(await w.svc.addActor(w.combat, gob)).toEqual({ ok: true, placed: false });
    expect(w.combatants[1]).toMatchObject({ actorId: "gob", hidden: true });
    expect(w.combatants[1].tokenId).toBeUndefined();
  });
  it("placing creates a hidden unlinked token tagged with the encounter; a failure removes it (R4, R5, I8)", async () => {
    const w = world();
    await w.svc.addActor(w.combat, gob);
    const c = { ...w.combatants[0], actor: gob, update: vi.fn(async () => { throw new Error("nope"); }) };
    const grid = { size: 100 };
    const rect = { x: 0, y: 0, width: 1000, height: 1000 };
    expect(await w.svc.place(w.combat, c, { x: 150, y: 150 }, grid, rect, [])).toEqual({ ok: false, reason: "failed" });
    expect(w.tokens).toHaveLength(0);
    c.update = vi.fn(async () => {});
    const r = await w.svc.place(w.combat, c, { x: 150, y: 150 }, grid, rect, []);
    expect(r.ok).toBe(true);
    expect(w.tokens[0]).toMatchObject({ hidden: true, actorLink: false, x: 100, y: 100, flags: { buxaframework: { spawnedBy: "C1" } } });
    expect(c.update).toHaveBeenCalledWith({ tokenId: w.tokens[0].id, sceneId: "S1", hidden: true });
    expect(await w.svc.place(w.combat, c, { x: 150, y: 150 }, grid, rect, [{ x: 100, y: 100, w: 100, h: 100 }])).toEqual({ ok: false, reason: "blocked" });
    // A plan's copy that is not hidden is placed visible (owner 2026-11-14).
    c.flags = { buxaframework: { reveal: true } };
    await w.svc.place(w.combat, c, { x: 350, y: 350 }, grid, rect, []);
    expect(w.tokens.at(-1).hidden).toBe(false);
    expect(c.update).toHaveBeenLastCalledWith(expect.objectContaining({ hidden: false }));
  });
  it("deleting an encounter removes only the tokens it placed (R30)", async () => {
    const w = world();
    w.tokens.push({ id: "mine", flags: { buxaframework: { spawnedBy: "C1" } } }, { id: "other", flags: {} });
    expect(await w.svc.remove(w.combat)).toEqual({ removedTokens: 1 });
    expect(w.tokens.map((t) => t.id)).toEqual(["other"]);
    expect(w.combat.delete).toHaveBeenCalled();
  });
  it("revive needs HP above 0 (R8)", async () => {
    const w = world();
    const actor = { system: { attributes: { hp: { value: 0, max: 10 } } }, toggleStatusEffect: vi.fn() };
    const c = { actor, update: vi.fn() };
    expect(await w.svc.revive(c)).toEqual({ ok: false, reason: "still-down" });
    actor.system.attributes.hp.value = 3;
    expect(await w.svc.revive(c)).toEqual({ ok: true });
    expect(actor.toggleStatusEffect).toHaveBeenCalledWith("dead", { overlay: true, active: false });
  });
});

describe("combat pane view (M10-4)", () => {
  const L = (k) => k;
  const F = (k, d) => `${k}:${Object.values(d).join(",")}`;
  const turn = (o) => ({ id: "a", name: "Aria", img: "a.webp", initiative: 21, actorType: "character", level: 12, hp: { value: 41, max: 64 }, showHp: true, defeated: false, hidden: false, unplaced: false, current: false, owner: false, ...o });
  const base = { isGM: true, sceneId: "S1", combats: [{ id: "C1", name: "Combat 2", started: true }], combat: { id: "C1", name: "Combat 2", started: true, round: 3, sceneId: "S1" }, open: { dead: false, picker: false, row: null }, picker: { query: "", actors: [], shown: 150 } };
  it("running: the current row is gold and open; the defeated go to the drawer (R7, R29)", () => {
    const v = buildPaneView({ ...base, turns: [turn({ current: true }), turn({ id: "b", name: "Bandit", actorType: "npc", cr: 0.125, hp: { value: 0, max: 11 }, defeated: true })] }, { localize: L, format: F });
    expect(v.rows).toHaveLength(1);
    expect(v.rows[0]).toMatchObject({ on: true, open: true, ini: "21", sub: "BUXA.Cp.SubPlayer:12", hp: { pct: 64, text: "41/64" } });
    expect(v.dead).toMatchObject({ count: 1 });
    expect(v.dead.rows[0].sub).toBe(L("BUXA.Cp.SubNpc")); // no CR (owner 2026-11-14)
  });
  it("preparing: unplaced NPCs block Start (R30); players never see HP they may not see", () => {
    const v = buildPaneView({ ...base, combat: { ...base.combat, started: false }, turns: [turn({ initiative: null }), turn({ id: "g", actorType: "npc", unplaced: true, showHp: false })] }, { localize: L, format: F });
    expect(v.unplaced).toBe(1);
    expect(v.startWhy).toBe("BUXA.Cp.Why.unplaced");
    expect(v.rows[0].ini).toBe("–");
    expect(v.rows[1].hp).toBeNull();
  });
  it("the one acting stays in the list even when defeated (death saves, 2026-12-05)", () => {
    const v = buildPaneView({ ...base, turns: [turn({ current: true, defeated: true, hp: { value: 0, max: 64 } }), turn({ id: "b", name: "Bandit", actorType: "npc", defeated: true })] }, { localize: L, format: F });
    expect(v.rows.map((r) => r.id)).toEqual(["a"]);
    expect(v.dead.rows.map((r) => r.id)).toEqual(["b"]);
  });
  it("a player rolls initiative for their own character only, once (owner 2026-12-05)", () => {
    const v = buildPaneView({ ...base, isGM: false, combat: { ...base.combat, started: false }, turns: [turn({ initiative: null, owner: true }), turn({ id: "b", initiative: null }), turn({ id: "c", owner: true }), turn({ id: "g", actorType: "npc", initiative: null, owner: true })] }, { localize: L, format: F });
    expect(v.rows.map((r) => r.canRollIni)).toEqual([true, false, false, false]);
    expect(buildPaneView({ ...base, turns: [turn({ initiative: null, owner: true })] }, { localize: L, format: F }).rows[0].canRollIni).toBe(false);
  });
  it("the picker filters and pages (R32)", () => {
    const actors = Array.from({ length: 200 }, (_, i) => ({ id: `x${i}`, name: i % 2 ? `Goblin ${i}` : `Wolf ${i}`, img: "", type: "npc" }));
    const v = buildPaneView({ ...base, turns: [], open: { ...base.open, picker: true }, picker: { query: "gob", actors, shown: 50 } }, { localize: L, format: F });
    expect(v.picker.actors).toHaveLength(50);
    expect(v.picker.more).toBe("BUXA.Cp.ShowMore:50,100");
  });
});

import { actorPresets, newActorData } from "../src/core/creation/new-document.mjs";
describe("new actor presets (M11b, R21, board 39 A)", () => {
  it("Player, NPC, Boss, Mob, Summon (owner 2026-11-14; board 100)", () => {
    expect(actorPresets(["character", "npc", "vehicle", "group", "encounter"]).map((p) => p.id)).toEqual(["player", "npc", "boss", "mob", "summon"]);
    expect(actorPresets(["npc"]).map((p) => p.id)).toEqual(["npc", "boss", "mob", "summon"]);
  });
  it("an NPC preset stores its kind; a name is needed", () => {
    const presets = actorPresets(["character", "npc"]);
    const r = newActorData({ name: "  Ogre ", preset: "boss", folder: "F1" }, presets);
    expect(r).toMatchObject({ ok: true, data: { name: "Ogre", type: "npc", folder: "F1", flags: { buxaframework: { npc: { kind: "boss" } } } } });
    expect(newActorData({ name: "Aria", preset: "player" }, presets).data).toEqual({ name: "Aria", type: "character", folder: null });
    expect(newActorData({ name: " ", preset: "player" }, presets)).toEqual({ ok: false, reason: "name" });
    expect(newActorData({ name: "X", preset: "nope" }, presets)).toEqual({ ok: false, reason: "preset" });
  });
});
