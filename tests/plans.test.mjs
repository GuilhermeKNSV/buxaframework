import { describe, it, expect } from "vitest";
import { readPlans, applyPlans, battleUnits, freeSpot, copyName, emptyPlans, PARTY, PLAN_LIMITS } from "../src/core/combat/plans.mjs";

const run = (state, ...actions) => actions.reduce((s, a) => { const r = applyPlans(s, a); if (!r.ok) throw new Error(`${a.type}: ${r.reason}`); return r.plans; }, state);

describe("encounter plans (board 52 B)", () => {
  it("unknown or broken data reads as empty, never misread", () => {
    expect(readPlans(null)).toEqual(emptyPlans());
    expect(readPlans({ schemaVersion: 9, plans: [{ id: "a" }] }).plans).toEqual([]);
    const r = readPlans({ schemaVersion: 1, tabs: [{ id: "main", name: "x" }, { id: "t1", name: "Act 1" }], folders: [{ id: "f1", tab: "gone" }], plans: [{ id: "p1", tab: "t1", folder: "f1", units: [{ id: "u", actor: "A1", spots: [] }] }] });
    expect(r.tabs).toEqual([{ id: "t1", name: "Act 1" }]);
    expect(r.folders[0].tab).toBe("main");
    expect(r.plans[0]).toMatchObject({ tab: "t1", folder: null, units: [] });
  });

  it("tabs, folders and plans; removing a tab or folder keeps its plans", () => {
    let s = run(emptyPlans(), { type: "addTab", id: "t1", name: "Act 1" }, { type: "addFolder", id: "f1", name: "Bosses", tab: "t1" },
      { type: "addPlan", id: "p1", name: "Ogre's lair", tab: "t1", folder: "f1" });
    expect(readPlans(s).plans[0]).toMatchObject({ tab: "t1", folder: "f1" });
    s = run(s, { type: "removeFolder", id: "f1" });
    expect(readPlans(s).plans[0].folder).toBeNull();
    s = run(s, { type: "removeTab", id: "t1" });
    expect(readPlans(s).plans[0].tab).toBe("main");
    expect(applyPlans(s, { type: "addTab", id: "main" }).ok).toBe(false);
  });

  it("adding the same actor again adds a copy beside it; copies can be set", () => {
    let s = run(emptyPlans(), { type: "addPlan", id: "p", name: "Wolves" }, { type: "addUnit", plan: "p", id: "u1", actor: "WOLF" }, { type: "addUnit", plan: "p", id: "u2", actor: "WOLF" });
    let u = readPlans(s).plans[0].units;
    expect(u).toHaveLength(1);
    expect(u[0].spots).toHaveLength(2);
    expect(u[0].hidden).toBe(false);
    s = run(s, { type: "copies", plan: "p", unit: "u1", n: 4 });
    u = readPlans(s).plans[0].units[0];
    expect(new Set(u.spots.map((x) => `${x.x},${x.y}`)).size).toBe(4);
    s = run(s, { type: "copies", plan: "p", unit: "u1", n: 1 });
    expect(readPlans(s).plans[0].units[0].spots).toHaveLength(1);
  });

  it("moving a copy onto another makes them trade places; spots stay on the board", () => {
    let s = run(emptyPlans(), { type: "addPlan", id: "p", name: "x" }, { type: "addUnit", plan: "p", id: "a", actor: "A" }, { type: "addUnit", plan: "p", id: "b", actor: "B" });
    const [a, b] = readPlans(s).plans[0].units;
    s = run(s, { type: "moveSpot", plan: "p", unit: "a", index: 0, x: b.spots[0].x, y: b.spots[0].y });
    const [a2, b2] = readPlans(s).plans[0].units;
    expect(a2.spots[0]).toEqual(b.spots[0]);
    expect(b2.spots[0]).toEqual(a.spots[0]);
    s = run(s, { type: "moveSpot", plan: "p", unit: "a", index: 0, x: 99, y: -5 });
    expect(readPlans(s).plans[0].units[0].spots[0]).toEqual({ x: PLAN_LIMITS.board.w - 1, y: 0 });
  });

  it("battle: copies with names and offsets; the party becomes each character, shown", () => {
    const s = run(emptyPlans(), { type: "addPlan", id: "p", name: "x" }, { type: "addUnit", plan: "p", id: "g", actor: "GOB" }, { type: "copies", plan: "p", unit: "g", n: 2 },
      { type: "hidden", plan: "p", unit: "g", value: true }, { type: "addUnit", plan: "p", id: "pt", actor: PARTY });
    const units = battleUnits(readPlans(s).plans[0], ["PC1", "PC2"]);
    expect(units.filter((u) => u.actorId === "GOB").map((u) => [u.copy, u.of, u.hidden])).toEqual([[1, 2, true], [2, 2, true]]);
    expect(units.filter((u) => u.party).map((u) => [u.actorId, u.hidden])).toEqual([["PC1", false], ["PC2", false]]);
    expect(Math.min(...units.map((u) => u.dx))).toBe(0);
    expect(new Set(units.map((u) => `${u.dx},${u.dy}`)).size).toBe(units.length);
    expect(copyName("Goblin", 2, 3)).toBe("Goblin 2");
    expect(copyName("Ogre", 1, 1)).toBe("Ogre");
  });

  it("freeSpot finds the nearest empty square and null when the board is full", () => {
    expect(freeSpot([], { x: 2, y: 2 })).toEqual({ x: 2, y: 2 });
    expect(freeSpot([{ x: 2, y: 2 }], { x: 2, y: 2 })).not.toEqual({ x: 2, y: 2 });
    const all = [];
    for (let x = 0; x < PLAN_LIMITS.board.w; x++) for (let y = 0; y < PLAN_LIMITS.board.h; y++) all.push({ x, y });
    expect(freeSpot(all)).toBeNull();
  });
});

import { createPlans } from "../src/services/plans.mjs";

describe("Start battle (services/plans)", () => {
  const world = (state) => {
    let stored = state;
    const registry = { get: () => stored, set: async (_k, v) => { stored = v; return { ok: true }; } };
    const made = [];
    const combat = { createEmbeddedDocuments: async (_t, data) => { made.push(...data); return data; }, delete: async () => {} };
    const encounter = { create: async (_s, _n, _w, name) => Object.assign(combat, { name }) };
    const actors = { GOB: { id: "GOB", name: "Goblin" }, PC1: { id: "PC1", name: "Aria" } };
    const scene = { id: "S1", tokens: [{ id: "T1", actorId: "GOB", hidden: true }] };
    const svc = createPlans({ registry, encounter, isGM: () => true, partyIds: () => ["PC1"], actorOf: (id) => actors[id], tokensOf: (sc, id) => sc.tokens.filter((t) => t.actorId === id) });
    return { svc, made, scene, combat };
  };
  it("uses tokens already on the scene, the rest wait in formation; the party joins shown", async () => {
    const s = run(emptyPlans(), { type: "addPlan", id: "p", name: "Ambush" }, { type: "addUnit", plan: "p", id: "g", actor: "GOB" }, { type: "copies", plan: "p", unit: "g", n: 3 },
      { type: "addUnit", plan: "p", id: "pt", actor: PARTY });
    const { svc, made, scene, combat } = world(s);
    const r = await svc.start("p", scene);
    expect(r).toMatchObject({ ok: true, unplaced: 2 });
    expect(combat.name).toBe("Ambush");
    expect(made[0]).toMatchObject({ actorId: "GOB", tokenId: "T1", name: "Goblin 1" });
    // Not hidden unless chosen (owner 2026-11-14): shown in the battle and placed visible.
    expect(made.slice(1, 3).map((d) => [d.name, d.hidden, d.flags.buxaframework.reveal, Boolean(d.flags.buxaframework.formation)])).toEqual([["Goblin 2", false, true, true], ["Goblin 3", false, true, true]]);
    expect(made[3]).toEqual({ actorId: "PC1", hidden: false });
  });
  it("refuses an empty plan, a missing one and no scene", async () => {
    const s = run(emptyPlans(), { type: "addPlan", id: "p", name: "Empty" });
    const { svc, scene } = world(s);
    expect((await svc.start("p", scene)).reason).toBe("empty");
    expect((await svc.start("zz", scene)).reason).toBe("missing");
    expect((await svc.start("p", null)).reason).toBe("no-scene");
  });
});
