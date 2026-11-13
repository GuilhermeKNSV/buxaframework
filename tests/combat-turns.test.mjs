import { describe, it, expect, vi } from "vitest";
import fc from "fast-check";
import { turnSteps, turnKey, tickOf, passOf, isDown } from "../src/core/combat/turns.mjs";
import { createCombatTurns } from "../src/integrations/combat-turns.mjs";
import { defaultEffect } from "../src/core/effects/template.mjs";

const order = ["a", "b", "c"];
const st = (round, turn) => ({ round, turn, combatantId: order[turn] });

describe("combat turns: core (M10-1)", () => {
  it("a turn is the active combatant moving forward (R38)", () => {
    expect(turnSteps(st(1, 0), st(1, 1), order)).toEqual({ end: "a", start: "b", passed: {}, passedAll: 0 });
    expect(turnSteps(st(1, 2), st(2, 0), order)).toEqual({ end: "c", start: "a", passed: {}, passedAll: 0 });
    expect(turnSteps(st(1, 1), st(1, 1), order)).toBeNull();
    expect(turnSteps(st(1, 2), st(1, 1), order)).toBeNull();
    expect(turnSteps(st(2, 0), st(1, 2), order)).toBeNull();
    expect(turnSteps({ round: 0, turn: null, combatantId: null }, st(1, 0), order)).toEqual({ end: null, start: "a", passed: {}, passedAll: 0 });
  });
  it("a jump is one transition with the jumped turns counted (R10)", () => {
    expect(turnSteps(st(1, 0), st(3, 1), order)).toEqual({ end: "a", start: "b", passed: { b: 2, c: 2, a: 2 }, passedAll: 6 });
  });
  it("jumped turns always equal the distance minus one", () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: 6 }), fc.integer({ min: 0, max: 2 }), fc.integer({ min: 0, max: 5 }), fc.integer({ min: 0, max: 2 }), (r, t, dr, t2) => {
      const a = st(r, t);
      const b = st(r + dr, t2);
      const dist = dr * 3 + t2 - t;
      const s = turnSteps(a, b, order);
      if (dist <= 0) return s === null;
      return s.passedAll === dist - 1;
    }));
  });
  it("the same state is one key", () => {
    expect(turnKey("c1", st(1, 0))).toBe(turnKey("c1", { ...st(1, 0) }));
    expect(turnKey("c1", st(1, 0))).not.toBe(turnKey("c1", st(1, 1)));
  });
  const inst = (effect, o = {}) => ({ via: "use", remaining: effect.mode === "timed" ? effect.turns : null, effect: { ...defaultEffect(), ...effect }, ...o });
  it("ticks follow the effect's turn rule and count at its moment", () => {
    const own = inst({ mode: "timed", turns: 1, countAt: "end", turnRule: "own" });
    expect(tickOf(own, "start", true)).toBeNull();
    expect(tickOf(own, "end", false)).toBeNull();
    expect(tickOf(own, "end", true)).toEqual({ run: false, remaining: 0, expires: true });
    const every = inst({ mode: "timed", turns: 3, countAt: "start", turnRule: "every" });
    expect(tickOf(every, "start", false)).toEqual({ run: false, remaining: 2, expires: false });
    const worn = inst({ mode: "timed", turns: 1, countAt: "end", turnRule: "own" }, { via: "equipped" });
    expect(tickOf(worn, "end", true)).toBeNull();
    const regen = inst({ mode: "permanent", triggers: { ...defaultEffect().triggers, start: { on: true, payloads: [] } } });
    expect(tickOf(regen, "start", true)).toEqual({ run: true, remaining: null, expires: false });
    expect(passOf(regen, 3, 3)).toBeNull();
    expect(passOf(own, 0, 4)).toBeNull();
    expect(passOf(every, 0, 4)).toEqual({ remaining: 0, expires: true });
  });
  it("unknown or empty HP never counts as 0 (R37)", () => {
    expect(isDown({ value: 0, max: 10 })).toBe(true);
    expect(isDown({ value: -3, max: 10 })).toBe(true);
    expect(isDown({ value: 1, max: 10 })).toBe(false);
    expect(isDown({ value: 0, max: 0 })).toBe(false);
    expect(isDown({ value: null, max: 10 })).toBe(false);
    expect(isDown(null)).toBe(false);
  });
});

function setup({ gm = true } = {}) {
  const hooks = {};
  const ticks = [];
  const emitted = [];
  const mk = (id, hp) => ({ uuid: `Actor.${id}`, system: { attributes: { hp: { value: hp, max: 10 } } }, toggleStatusEffect: vi.fn(async () => {}) });
  const actors = { a: mk("a", 5), b: mk("b", 5) };
  const combatant = (id) => {
    const c = { id, name: id, actor: actors[id], defeated: false, flags: {}, get isDefeated() { return this.defeated; },
      update: vi.fn(async (d) => { c.defeated = d.defeated; c.flags = { buxaframework: { autoDefeated: d["flags.buxaframework.autoDefeated"] } }; }) };
    return c;
  };
  const list = [combatant("a"), combatant("b")];
  const combat = { id: "c1", started: true, turns: list, combatants: { contents: list, get: (id) => list.find((c) => c.id === id) } };
  const env = { game: { user: { isActiveGM: gm }, combats: { contents: [combat] } }, CONFIG: { specialStatusEffects: { DEFEATED: "dead" } }, Hooks: { on: (n, f) => { hooks[n] = f; } } };
  const svc = createCombatTurns({ env, events: { emit: (n, p) => emitted.push([n, p]) }, effects: { tick: async (actor, phase, own, passed) => ticks.push([actor.uuid, phase, own, passed?.all ?? null]) }, logger: { error: vi.fn() } });
  svc.start();
  return { svc, hooks, ticks, emitted, combat, list, actors };
}

describe("combat turns: stream (M10-1)", () => {
  it("ends the old turn and starts the new one for every actor, once per real change (R11)", async () => {
    const w = setup();
    const prev = { round: 1, turn: 0, combatantId: "a" };
    const cur = { round: 1, turn: 1, combatantId: "b" };
    await w.svc.onTurn(w.combat, prev, cur);
    await w.svc.onTurn(w.combat, prev, cur);
    expect(w.ticks).toEqual([["Actor.a", "end", true, null], ["Actor.b", "end", false, null], ["Actor.a", "start", false, null], ["Actor.b", "start", true, null]]);
    expect(w.emitted.filter((e) => e[0] === "combat:turn")).toHaveLength(1);
  });
  it("only the active GM processes turns", async () => {
    const w = setup({ gm: false });
    await w.svc.onTurn(w.combat, { round: 1, turn: 0, combatantId: "a" }, { round: 1, turn: 1, combatantId: "b" });
    expect(w.ticks).toHaveLength(0);
  });
  it("0 HP marks defeated; healing revives only those Buxa marked (R29)", async () => {
    const w = setup();
    w.actors.a.system.attributes.hp.value = 0;
    w.hooks.updateActor(w.actors.a, { system: { attributes: { hp: { value: 0 } } } });
    await vi.waitFor(() => expect(w.list[0].defeated).toBe(true));
    expect(w.actors.a.toggleStatusEffect).toHaveBeenCalledWith("dead", { overlay: true, active: true });
    w.actors.a.system.attributes.hp.value = 4;
    w.hooks.updateActor(w.actors.a, { system: { attributes: { hp: { value: 4 } } } });
    await vi.waitFor(() => expect(w.list[0].defeated).toBe(false));
    // Defeated by hand stays defeated.
    w.list[1].defeated = true;
    await w.svc.check(w.combat, w.list[1]);
    expect(w.list[1].update).not.toHaveBeenCalled();
  });
});
