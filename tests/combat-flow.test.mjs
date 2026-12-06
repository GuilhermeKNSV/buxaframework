import { describe, it, expect, vi } from "vitest";
import { createCombatFlow, COMBAT_OPS } from "../src/services/combat-flow.mjs";
import { newAttack, newResult } from "../src/core/attacks/attacks.mjs";
import { defaultCombatDefaults } from "../src/core/attacks/defaults.mjs";
import { readSession, stageOf, appliedKey } from "../src/core/attacks/session.mjs";

const die = (o = {}) => ({ id: "d1", name: "", label: "Slashing", mode: "fixed", count: 2, faces: 2, modifier: { kind: "none" }, bonus: 0, rollMode: "normal", purpose: "damage", ...o });

/** A fake dice roller: faces come from a queue; numbers after the dice are added; kh/kl keep the best/worst. */
function fakeRoll(queue) {
  return vi.fn(async (formula, o = {}) => {
    const m = /^(\d+)d(\d+)(k[hl](\d+))?/.exec(formula);
    const flat = [...formula.replace(/\[[^\]]*\]/g, "").replace(/^(\d+)d(\d+)(k[hl]\d+)?/, "").matchAll(/([+-])\s*(\d+)/g)].reduce((a, x) => a + (x[1] === "-" ? -1 : 1) * Number(x[2]), 0);
    if (!m) return { total: flat, dice: [] };
    const n = Number(m[1]), faces = Number(m[2]);
    const rolled = Array.from({ length: n }, () => (o.maximize ? faces : queue.shift() ?? 1));
    const keep = m[3] ? Number(m[4]) : n;
    const sorted = [...rolled].sort((a, b) => (m[3]?.startsWith("kl") ? a - b : b - a)).slice(0, keep);
    const results = rolled.map((r) => ({ result: r, active: true }));
    if (m[3]) { const kept = [...sorted]; for (const x of results) { const i = kept.indexOf(x.result); if (i >= 0) kept.splice(i, 1); else x.active = false; } }
    return { total: sorted.reduce((a, b) => a + b, 0) + flat, dice: [{ results }] };
  });
}

function world({ attack, isGM = true, queue = [], mp = 20 }) {
  const res = { "Actor.hero": { mp: { value: mp, max: 20 } }, "Actor.g1": { mp: { value: 9, max: 9 } }, "Actor.g2": { mp: { value: 0, max: 0 } } };
  const actor = (uuid) => ({ uuid, documentName: "Actor", isOwner: true, testUserPermission: () => isGM });
  const actors = { "Actor.hero": actor("Actor.hero"), "Actor.g1": actor("Actor.g1"), "Actor.g2": actor("Actor.g2") };
  const item = { uuid: "Actor.hero.Item.sword", name: "Iron Sword", actor: actors["Actor.hero"], rules: { combat: { attacks: [attack] } } };
  const store = new Map();
  const me = { id: isGM ? "gm" : "p1", isGM, isActiveGM: isGM };
  const deps = {
    roll: fakeRoll(queue), statsOf: () => null, defaults: () => defaultCombatDefaults(), rulesOf: (it) => it.rules, logger: { error: vi.fn(), warn: vi.fn() },
    fromUuid: async (u) => (u === item.uuid ? item : actors[u] ?? null), user: () => me, userById: (id) => ({ id, isGM: id === "gm" }),
    resources: { get: (a, id) => res[a.uuid]?.[id] ?? null, change: vi.fn(async (a, id, d) => { res[a.uuid][id].value += d; return { ok: true }; }) },
    applyDamage: vi.fn(async (_a, amount) => ({ delta: amount })), giveEffect: vi.fn(async () => ({ ok: true })), takeStacks: vi.fn(async () => ({ ok: true })),
    messages: {
      create: async (session) => { const m = { id: `m${store.size + 1}`, flags: { buxaframework: { combatUse: session } } }; store.set(m.id, m); return m; },
      get: (id) => store.get(id), update: async (m, s) => { m.flags.buxaframework.combatUse = s; }
    },
    authority: { register: vi.fn(), request: vi.fn() }
  };
  const flow = createCombatFlow(deps);
  const sessionOf = (id) => readSession(store.get(id).flags.buxaframework);
  return { flow, deps, res, item, sessionOf, attack };
}

const sword = () => {
  const a = newAttack("normal", "Normal attack", "x");
  a.test.bonus = 3;
  a.test.counter.bonus = 2;
  a.results = [newResult("sweep", "range", { from: 1, to: 15, name: "Sweep", dice: [die()] }), newResult("strong", "range", { from: 16, to: null, name: "Strong", dice: [die({ id: "d2", count: 1, faces: 10 })] })];
  return a;
};

describe("combat flow: a sword attack, start to finish", () => {
  it("roll 14+3 → drag onto the goblin → it rolls 10+2 → Sweep 2d2 → applied once → the GM undoes it", async () => {
    const w = world({ attack: sword(), queue: [14, 10, 1, 2] });
    const s0 = await w.flow.start(w.item, "normal");
    expect(s0.ok).toBe(true);
    const id = s0.message.id;
    expect(w.sessionOf(id).test).toMatchObject({ total: 17, natural: 14, formula: "1d20+3" });
    expect(stageOf(w.sessionOf(id), w.attack)).toBe("target");
    expect((await w.flow.challenge(id, [{ actor: "Actor.g1", name: "Goblin" }])).ok).toBe(true);
    expect(stageOf(w.sessionOf(id), w.attack)).toBe("counter");
    expect(await w.flow.counter(id, "Actor.g1")).toMatchObject({ ok: true, decided: { outcome: "win", total: 17 } });
    expect(stageOf(w.sessionOf(id), w.attack)).toBe("results");
    const n = await w.flow.next(id);
    expect(n.rolls).toMatchObject([{ id: "sweep.d1", total: 3, max: 4 }]);
    expect(stageOf(w.sessionOf(id), w.attack)).toBe("done");
    expect(await w.flow.apply(id, "sweep.d1", "Actor.g1")).toMatchObject({ ok: true, record: { kind: "damage", amount: 3 } });
    expect(w.deps.applyDamage).toHaveBeenLastCalledWith(expect.objectContaining({ uuid: "Actor.g1" }), 3, expect.anything());
    expect(await w.flow.apply(id, "sweep.d1", "Actor.g1")).toEqual({ ok: false, reason: "already-applied" });
    expect((await w.flow.undo(id, appliedKey("sweep.d1", "Actor.g1"))).ok).toBe(true);
    expect(w.deps.applyDamage).toHaveBeenLastCalledWith(expect.anything(), -3, null);
    expect(w.sessionOf(id).applied).toEqual({});
  });
  it("a natural 20 maxes the damage (module default); the attacker can't be their own target", async () => {
    const w = world({ attack: sword(), queue: [20, 19] });
    const id = (await w.flow.start(w.item, "normal")).message.id;
    expect((await w.flow.challenge(id, [{ actor: "Actor.hero" }])).reason).toBe("no-target");
    await w.flow.challenge(id, [{ actor: "Actor.g1" }]);
    await w.flow.counter(id, "Actor.g1");
    expect(w.sessionOf(id).crit).toBe("max");
    expect((await w.flow.next(id)).rolls[0]).toMatchObject({ id: "strong.d2", total: 10 });
  });
  it("advantage rolls two d20 and keeps the best", async () => {
    const w = world({ attack: sword(), queue: [4, 15] });
    const id = (await w.flow.start(w.item, "normal", { rollMode: "advantage" })).message.id;
    expect(w.sessionOf(id).test).toMatchObject({ formula: "2d20kh1+3", natural: 15, total: 18, mode: "advantage" });
  });
});

describe("combat flow: costs and several targets", () => {
  it("fireball: 5 MP on use; two goblins dodge on their own; the one who dodged takes half", async () => {
    const a = newAttack("fire", "Fireball", "hit");
    a.test.multi = true;
    a.test.dodged = "half";
    a.results[0].dice = [die({ count: 2, faces: 6 })];
    a.costs = [{ id: "c", resource: "mp", amount: 5, when: "use" }];
    const w = world({ attack: a, queue: [15, 9, 17, 4, 5] });
    const id = (await w.flow.start(w.item, "fire")).message.id;
    expect(w.res["Actor.hero"].mp.value).toBe(15);
    await w.flow.challenge(id, [{ actor: "Actor.g1" }, { actor: "Actor.g2" }]);
    await w.flow.counter(id, "Actor.g1");
    await w.flow.counter(id, "Actor.g2");
    expect(w.sessionOf(id).targets.map((t) => t.decided.outcome)).toEqual(["win", "loss"]);
    await w.flow.next(id);
    expect((await w.flow.apply(id, "hit.d1", "Actor.g1")).record.amount).toBe(9);
    expect((await w.flow.apply(id, "hit.d1", "Actor.g2")).record.amount).toBe(4);
  });
  it("a damage steal takes only the half a dodging goblin was dealt", async () => {
    const a = newAttack("drain", "Drain", "hit");
    Object.assign(a.test, { multi: true, dodged: "half" });
    a.results[0].dice = [die({ count: 2, faces: 6 })];
    a.results[0].steal = { amount: "damage", resource: "mp", byCategory: [] };
    const w = world({ attack: a, queue: [15, 17, 9, 4, 5] });
    const id = (await w.flow.start(w.item, "drain")).message.id;
    await w.flow.challenge(id, [{ actor: "Actor.g1" }, { actor: "Actor.g2" }]);
    await w.flow.counter(id, "Actor.g1");
    await w.flow.counter(id, "Actor.g2");
    await w.flow.next(id);
    expect((await w.flow.apply(id, "fx:hit", "Actor.g1")).record.steal).toEqual({ resource: "mp", amount: 4 });
    expect(w.res["Actor.g1"].mp.value).toBe(5);
  });
  it("a rerolled tie with one goblin doesn't change the test the other goblin is judged against", async () => {
    const a = newAttack("fire", "Fireball", "hit");
    Object.assign(a.test, { multi: true, tie: "reroll" });
    const w = world({ attack: a, queue: [10, 10, 3, 2, 8] });
    const id = (await w.flow.start(w.item, "fire")).message.id;
    await w.flow.challenge(id, [{ actor: "Actor.g1" }, { actor: "Actor.g2" }]);
    await w.flow.counter(id, "Actor.g1");
    await w.flow.counter(id, "Actor.g2");
    const s = w.sessionOf(id);
    expect(s.test.total).toBe(10);
    expect(s.targets.map((t) => [t.decided.outcome, t.decided.total])).toEqual([["win", 3], ["win", 10]]);
  });
  it("slow: 5 MP only on a win; nothing on a loss", async () => {
    const mk = () => { const a = newAttack("slow", "Slow", "hit"); a.costs = [{ id: "c", resource: "mp", amount: 5, when: "win" }]; a.results[0].attached = [{ id: "e", uuid: "Item.slow", target: "target" }]; return a; };
    const win = world({ attack: mk(), queue: [15, 4] });
    const id = (await win.flow.start(win.item, "slow")).message.id;
    await win.flow.challenge(id, [{ actor: "Actor.g1" }]);
    await win.flow.counter(id, "Actor.g1");
    expect(win.res["Actor.hero"].mp.value).toBe(15);
    expect((await win.flow.apply(id, "fx:hit", "Actor.g1")).ok).toBe(true);
    expect(win.deps.giveEffect).toHaveBeenCalledWith(expect.objectContaining({ uuid: "Actor.g1" }), "Item.slow", expect.anything());
    const loss = world({ attack: mk(), queue: [3, 14] });
    const id2 = (await loss.flow.start(loss.item, "slow")).message.id;
    await loss.flow.challenge(id2, [{ actor: "Actor.g1" }]);
    await loss.flow.counter(id2, "Actor.g1");
    expect(loss.res["Actor.hero"].mp.value).toBe(20);
    expect((await loss.flow.apply(id2, "fx:hit", "Actor.g1")).reason).toBe("not-for-target");
  });
  it("not enough MP: nothing is rolled or posted", async () => {
    const a = sword();
    a.costs = [{ id: "c", resource: "mp", amount: 50, when: "use" }];
    const w = world({ attack: a });
    expect((await w.flow.start(w.item, "normal")).reason).toBe("cannot-afford");
    expect(w.deps.roll).not.toHaveBeenCalled();
  });
  it("a CD test is decided at once and pays its win cost", async () => {
    const a = sword();
    Object.assign(a.test, { against: "cd", cd: { op: "atLeast", value: 15, max: null } });
    a.costs = [{ id: "c", resource: "mp", amount: 2, when: "win" }];
    const w = world({ attack: a, queue: [13] });
    const id = (await w.flow.start(w.item, "normal")).message.id;
    expect(w.sessionOf(id).decided).toMatchObject({ outcome: "win", total: 16 });
    expect(w.res["Actor.hero"].mp.value).toBe(18);
    expect(stageOf(w.sessionOf(id), a)).toBe("results");
  });
  it("a player's counter-roll and apply go through the GM", async () => {
    const w = world({ attack: sword(), isGM: false, queue: [14, 10] });
    w.deps.authority.request.mockResolvedValue({ ok: true, result: { ok: true } });
    const id = (await w.flow.start(w.item, "normal")).message.id;
    await w.flow.challenge(id, [{ actor: "Actor.g1" }]);
    await w.flow.counter(id, "Actor.g1");
    expect(w.deps.authority.request).toHaveBeenCalledWith(COMBAT_OPS.counter, expect.objectContaining({ actor: "Actor.g1", roll: expect.objectContaining({ total: 12 }) }));
    expect((await w.flow.undo(id, "x|y")).reason).toBe("not-allowed");
  });
  it("a second (not active) GM's apply, settle and undo run on the active GM, so two GMs never both apply", async () => {
    const w = world({ attack: sword(), queue: [14, 10, 1, 2] });
    const id = (await w.flow.start(w.item, "normal")).message.id;
    await w.flow.challenge(id, [{ actor: "Actor.g1" }]);
    await w.flow.counter(id, "Actor.g1");
    await w.flow.next(id);
    w.deps.user().isActiveGM = false;
    w.deps.authority.request.mockResolvedValue({ ok: true, result: { ok: true } });
    await w.flow.apply(id, "sweep.d1", "Actor.g1");
    await w.flow.decide(id, "Actor.g1", "win");
    await w.flow.undo(id, "sweep.d1|Actor.g1");
    expect(w.deps.authority.request.mock.calls.map((c) => c[0])).toEqual([COMBAT_OPS.apply, COMBAT_OPS.decide, COMBAT_OPS.undo]);
    expect(w.deps.applyDamage).not.toHaveBeenCalled();
    w.flow.register();
    const [, onUndo] = w.deps.authority.register.mock.calls.find((c) => c[0] === COMBAT_OPS.undo);
    expect((await onUndo({ payload: { message: id, key: "x|y" }, senderId: "p1" })).reason).toBe("not-allowed");
  });
});

describe("combat flow: guards found in review", () => {
  it("a check or other die is never applied to a creature as damage", async () => {
    const a = newAttack("probe", "Probe", "hit");
    a.results[0].dice = [die(), die({ id: "d2", purpose: "check" }), die({ id: "d3", purpose: "other" })];
    const w = world({ attack: a, queue: [1, 1, 1, 1, 1, 1] });
    const id = (await w.flow.start(w.item, "probe", { skipTest: true })).message.id;
    await w.flow.next(id);
    expect(await w.flow.apply(id, "hit.d2", "Actor.g1")).toEqual({ ok: false, reason: "not-for-target" });
    expect(await w.flow.apply(id, "hit.d3", "Actor.g1")).toEqual({ ok: false, reason: "not-for-target" });
    expect(w.deps.applyDamage).not.toHaveBeenCalled();
    expect((await w.flow.apply(id, "hit.d1", "Actor.g1")).ok).toBe(true);
  });
  it("extras that gave effects can't be undone (a second apply would double them)", async () => {
    const a = newAttack("slow", "Slow", "hit");
    a.results[0].attached = [{ id: "e", uuid: "Item.slow", target: "target" }];
    const w = world({ attack: a });
    const id = (await w.flow.start(w.item, "slow", { skipTest: true })).message.id;
    expect((await w.flow.apply(id, "fx:hit", "Actor.g1")).ok).toBe(true);
    expect(await w.flow.undo(id, appliedKey("fx:hit", "Actor.g1"))).toEqual({ ok: false, reason: "not-applied" });
    expect(await w.flow.apply(id, "fx:hit", "Actor.g1")).toEqual({ ok: false, reason: "already-applied" });
    expect(w.deps.giveEffect).toHaveBeenCalledTimes(1);
  });
  it("no new targets once the use is settled (win cost paid)", async () => {
    const a = sword();
    a.test.multi = true;
    a.costs = [{ id: "w", resource: "mp", amount: 5, when: "win" }, { id: "l", resource: "mp", amount: 3, when: "loss" }];
    const w = world({ attack: a, queue: [15, 4, 1, 1] });
    const id = (await w.flow.start(w.item, "normal")).message.id;
    await w.flow.challenge(id, [{ actor: "Actor.g1" }]);
    await w.flow.counter(id, "Actor.g1");
    expect(w.res["Actor.hero"].mp.value).toBe(15);
    expect(await w.flow.challenge(id, [{ actor: "Actor.g2" }])).toEqual({ ok: false, reason: "no-counter" });
    expect(w.sessionOf(id).targets.map((t) => t.actor)).toEqual(["Actor.g1"]);
  });
  it("if the card can't be posted, every cost paid is given back", async () => {
    const a = sword();
    Object.assign(a.test, { against: "cd", cd: { op: "atLeast", value: 15, max: null } });
    a.costs = [{ id: "u", resource: "mp", amount: 4, when: "use" }, { id: "w", resource: "mp", amount: 2, when: "win" }];
    const w = world({ attack: a, queue: [13, 13] });
    w.deps.messages.create = async () => { throw new Error("db"); };
    expect(await w.flow.start(w.item, "normal")).toEqual({ ok: false, reason: "failed" });
    expect(w.res["Actor.hero"].mp.value).toBe(20);
    w.deps.messages.create = async () => null;
    expect(await w.flow.start(w.item, "normal")).toEqual({ ok: false, reason: "failed" });
    expect(w.res["Actor.hero"].mp.value).toBe(20);
  });
  it("Next goes through the active GM one press at a time: author and GM pressing together roll once", async () => {
    const a = newAttack("cut", "Cut", "hit");
    a.results[0].dice = [die({ count: 1, faces: 10 })];
    const w = world({ attack: a, queue: [8, 3] });
    const id = (await w.flow.start(w.item, "cut", { skipTest: true })).message.id;
    const [first, second] = await Promise.all([w.flow.next(id), w.flow.next(id)]);
    expect(first).toMatchObject({ ok: true, rolls: [{ total: 8 }] });
    expect(second).toEqual({ ok: false, reason: "nothing-to-roll" });
    expect(w.sessionOf(id).rolls.map((r) => r.total)).toEqual([8]);
    const p = world({ attack: a, isGM: false, queue: [5] });
    p.deps.authority.request.mockResolvedValue({ ok: true, result: { ok: true } });
    const pid = (await p.flow.start(p.item, "cut", { skipTest: true })).message.id;
    await p.flow.next(pid);
    expect(p.deps.authority.request).toHaveBeenCalledWith(COMBAT_OPS.next, expect.objectContaining({ message: pid, rolls: [expect.objectContaining({ total: 5 })] }));
    expect(p.sessionOf(pid).rolls).toEqual([]);
  });
  it("a target whose token was deleted is dropped from the counter stage so the attack goes on", async () => {
    const a = sword();
    a.test.multi = true;
    const w = world({ attack: a, queue: [14, 10, 1, 2] });
    const id = (await w.flow.start(w.item, "normal")).message.id;
    await w.flow.challenge(id, [{ actor: "Actor.g1" }, { actor: "Actor.gone" }]);
    await w.flow.counter(id, "Actor.g1");
    expect(stageOf(w.sessionOf(id), a)).toBe("counter");
    expect(await w.flow.counter(id, "Actor.gone")).toEqual({ ok: true, dropped: "Actor.gone" });
    expect(w.sessionOf(id).targets.map((t) => t.actor)).toEqual(["Actor.g1"]);
    expect(stageOf(w.sessionOf(id), a)).toBe("results");
    w.flow.register();
    const [, onCounter] = w.deps.authority.register.mock.calls.find((c) => c[0] === COMBAT_OPS.counter);
    expect((await onCounter({ payload: { message: id, actor: "Actor.gone", gone: true }, senderId: "p9" })).reason).toBe("not-allowed");
  });
  it("apply and undo on a creature that was deleted give a clean reason (undo keeps the record)", async () => {
    const a = newAttack("cut", "Cut", "hit");
    a.results[0].dice = [die({ count: 1, faces: 10 })];
    const w = world({ attack: a, queue: [8] });
    const id = (await w.flow.start(w.item, "cut", { skipTest: true })).message.id;
    await w.flow.next(id);
    expect(await w.flow.apply(id, "hit.d1", "Actor.gone")).toEqual({ ok: false, reason: "no-target" });
    const key = appliedKey("hit.d1", "Actor.gone");
    w.deps.messages.get(id).flags.buxaframework.combatUse.applied[key] = { kind: "damage", amount: 8, delta: 8 };
    expect(await w.flow.undo(id, key)).toEqual({ ok: false, reason: "no-target" });
    expect(w.sessionOf(id).applied[key]).toBeTruthy();
    expect(w.deps.applyDamage).not.toHaveBeenCalled();
  });
  it("Undo puts HP and temp HP back exactly (records without the split fall back to applyDamage)", async () => {
    const a = newAttack("cut", "Cut", "hit");
    a.results[0].dice = [die({ count: 1, faces: 10 })];
    const w = world({ attack: a, queue: [8] });
    const hp = { value: 20, temp: 5, max: 30 };
    // 8 damage, halved by resistance to 4, all taken from temp HP.
    w.deps.applyDamage = vi.fn(async () => { hp.temp = 1; return { delta: 4, lost: { value: 0, temp: 4 } }; });
    w.deps.hp = { get: () => ({ ...hp }), set: vi.fn(async (_a, v) => Object.assign(hp, v)) };
    const id = (await w.flow.start(w.item, "cut", { skipTest: true })).message.id;
    await w.flow.next(id);
    expect((await w.flow.apply(id, "hit.d1", "Actor.g1")).record).toMatchObject({ delta: 4, lost: { value: 0, temp: 4 } });
    hp.value = 18; // something else hurt it since
    expect((await w.flow.undo(id, appliedKey("hit.d1", "Actor.g1"))).ok).toBe(true);
    expect(hp).toEqual({ value: 18, temp: 5, max: 30 });
    expect(w.deps.applyDamage).toHaveBeenCalledTimes(1);
  });
});
