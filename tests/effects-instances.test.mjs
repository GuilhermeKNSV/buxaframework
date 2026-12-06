import { describe, it, expect, vi } from "vitest";
import fc from "fast-check";
import { defaultEffect } from "../src/core/effects/template.mjs";
import { makeInstance, planApply, readInstance, instanceIncreases, triggerSteps, resourceDelta, canRemove, planEquipped, MAX_EFFECTS_PER_ACTOR, INSTANCE_VERSION } from "../src/core/effects/instances.mjs";
import { validateAttached, resolveTargets, attachedOf } from "../src/core/effects/attach.mjs";
import { ITEM_RULES_VERSION, defaultItemRules, validateItemRules } from "../src/core/items/rules.mjs";
import { attributeState } from "../src/core/progression/stats.mjs";
import { defaultProgressionConfig } from "../src/core/progression/config.mjs";
import { readLedger } from "../src/core/progression/ledger.mjs";
import { createEffectRuntime, APPLY_OPERATION } from "../src/services/effect-instances.mjs";
import { AuthorityRejection } from "../src/services/authority.mjs";

const MOD = "buxaframework";
const tpl = (over = {}, name = "Searing Mark") => ({ uuid: `Item.${name}`, name, img: "fire.svg", rarity: "epic", description: "", effect: { ...defaultEffect(), ...over } });
const drain = (value, mode = "flat") => ({ kind: "resource", op: "drain", resource: "hp", amount: { mode, value }, label: "fire" });

describe("applied effects: core (M5-6)", () => {
  it("apply again: refresh keeps stacks, stack adds up to the maximum, replace swaps (R21, R22)", () => {
    const first = makeInstance(tpl({ turns: 3 }), { via: "use", by: "u1", at: 1 });
    expect(planApply([], first)).toMatchObject({ action: "create" });
    const cur = [{ id: "a", instance: { ...first, stacks: 2, remaining: 1 } }];
    const refresh = planApply(cur, makeInstance(tpl({ turns: 3 }), { via: "use", at: 9 }));
    expect(refresh).toMatchObject({ action: "update", id: "a", capped: false, instance: { stacks: 2, remaining: 3 } });
    const stack = planApply(cur, makeInstance(tpl({ stack: { rule: "stack", max: 3 } }), { via: "use" }));
    expect(stack.instance.stacks).toBe(3);
    const capped = planApply([{ id: "a", instance: { ...first, stacks: 3 } }], makeInstance(tpl({ stack: { rule: "stack", max: 3 } }), { via: "use" }));
    expect(capped).toMatchObject({ capped: true, instance: { stacks: 3 } });
    expect(planApply(cur, makeInstance(tpl({ stack: { rule: "replace", max: 1 } }), { via: "use" }))).toMatchObject({ action: "replace", id: "a" });
  });
  it("an actor holds a bounded number of effects (R27)", () => {
    const many = Array.from({ length: MAX_EFFECTS_PER_ACTOR }, (_, i) => ({ id: `e${i}`, instance: makeInstance(tpl({}, `E${i}`), { via: "api" }) }));
    expect(planApply(many, makeInstance(tpl({}, "One more"), { via: "api" }))).toEqual({ action: "refuse", reason: "limit" });
    expect(planApply(many, makeInstance(tpl({}, "E3"), { via: "api" })).action).toBe("update");
  });
  it("stacks never pass the maximum, whatever the order of applications (I6)", () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: 6 }), fc.integer({ min: 1, max: 30 }), (max, times) => {
      let cur = [];
      for (let i = 0; i < times; i++) {
        const plan = planApply(cur, makeInstance(tpl({ stack: { rule: "stack", max } }), { via: "use" }));
        cur = [{ id: "a", instance: plan.instance }];
      }
      return cur[0].instance.stacks === Math.min(max, times);
    }));
  });
  it("unknown or broken stored data reads as absent (ADR 0001)", () => {
    const ok = makeInstance(tpl(), { via: "api" });
    expect(readInstance(ok)).toBe(ok);
    expect(readInstance({ ...ok, schemaVersion: INSTANCE_VERSION + 1 })).toBeNull();
    expect(readInstance({ ...ok, effect: { ...ok.effect, mode: "weird" } })).toBeNull();
    expect(readInstance(undefined)).toBeNull();
  });
  it("modifiers and turn ticks grow with stacks; applied amounts are clamped and reported as applied (I6, I8)", () => {
    const inst = { ...makeInstance(tpl({ modifiers: [{ target: { kind: "attribute", key: "dex", field: "mod" }, mode: "flat", value: -1 }], triggers: { ...defaultEffect().triggers, apply: { on: true, payloads: [drain(5)] }, end: { on: true, payloads: [drain(4)] }, start: { on: false, payloads: [drain(9)] } } }), { via: "use" }), stacks: 3 };
    expect(instanceIncreases(inst)[0]).toMatchObject({ value: -3, mode: "flat", target: { key: "dex", field: "mod" } });
    expect(triggerSteps(inst, "apply")[0]).toMatchObject({ sign: -1, times: 1 });
    expect(triggerSteps(inst, "end")[0].times).toBe(3);
    expect(triggerSteps(inst, "start")).toEqual([]);
    expect(resourceDelta(triggerSteps(inst, "end")[0], 0, { value: 10, max: 20 })).toEqual({ wanted: -12, delta: -10 });
    expect(resourceDelta({ sign: 1, mode: "percent", value: 50, times: 1 }, 0, { value: 15, max: 20 })).toEqual({ wanted: 10, delta: 5 });
    expect(resourceDelta({ sign: 1, mode: "dice", value: "2d4", times: 1 }, 6, { value: 20, max: 20 }).delta).toBe(0);
  });
  it("who may remove (owner answer): GM always, owners their helpful ones, harmful only when the world allows", () => {
    expect(canRemove({ isGM: true, isOwner: false, nature: "harmful" })).toBe(true);
    expect(canRemove({ isGM: false, isOwner: true, nature: "helpful" })).toBe(true);
    expect(canRemove({ isGM: false, isOwner: true, nature: "harmful", playersRemoveHarmful: false })).toBe(false);
    expect(canRemove({ isGM: false, isOwner: true, nature: "harmful", playersRemoveHarmful: true })).toBe(true);
    expect(canRemove({ isGM: false, isOwner: false, nature: "helpful" })).toBe(false);
  });
  it("attached effects: validated on the item, targets resolved before the use", () => {
    const rules = { ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION, attached: [{ id: "a", uuid: "Item.x", when: "use", target: "targeted" }, { id: "b", uuid: "Item.y", when: "equipped", target: "self" }] };
    expect(validateItemRules(rules)).toEqual([]);
    const errs = [];
    validateAttached({ attached: [{ id: "a", uuid: "", when: "later", target: "all" }, { id: "a", uuid: "Item.x", when: "use", target: "self" }] }, (f) => errs.push(f));
    expect(errs).toEqual(expect.arrayContaining(["attached.0.uuid", "attached.0.when", "attached.0.target", "attached.1.id"]));
    expect(attachedOf(rules, "equipped").map((a) => a.id)).toEqual(["b"]);
    expect(resolveTargets({ target: "self" }, { self: "A" })).toEqual({ ok: true, targets: ["A"] });
    expect(resolveTargets({ target: "targeted" }, { self: "A", targeted: [] })).toEqual({ ok: false, reason: "no-target" });
    expect(resolveTargets({ target: "targeted" }, { self: "A", targeted: ["B", "B", "C"] }).targets).toEqual(["B", "C"]);
    expect(resolveTargets({ target: "ask" }, { self: "A", picked: null })).toEqual({ ok: false, reason: "cancelled" });
  });
  it("worn items decide which equipped effects run", () => {
    const worn = [{ itemId: "i1", itemUuid: "A.i1", itemName: "Ring", attachment: { id: "a", uuid: "Item.x" } }];
    const on = { ...makeInstance(tpl(), { via: "equipped", sourceItemId: "i1", attachment: "a" }) };
    const stale = { ...makeInstance(tpl(), { via: "equipped", sourceItemId: "i2", attachment: "a" }) };
    const other = makeInstance(tpl(), { via: "use" });
    expect(planEquipped(worn, [])).toMatchObject({ add: [{ itemId: "i1" }], remove: [] });
    expect(planEquipped(worn, [{ id: "1", instance: on }, { id: "2", instance: stale }, { id: "3", instance: other }, { id: "4", instance: on }])).toEqual({ add: [], remove: ["2", "4"] });
  });
  it("a bonus on an attribute's modifier goes on top of it (items R29, effects R9)", () => {
    const cfg = defaultProgressionConfig();
    const attr = cfg.attributes[0];
    const ledger = readLedger(undefined).ledger;
    const base = attributeState(cfg, attr, ledger);
    const plus = attributeState(cfg, attr, ledger, [], [{ mode: "flat", value: 2, discovery: "revealed" }]);
    expect(plus.modifier).toBe(base.modifier + 2);
    expect(plus.modifierBase).toBe(base.modifier);
    expect(plus.value).toBe(base.value);
  });
});

// ---- service with fakes ---------------------------------------------------------------------------------
function world() {
  let n = 0;
  const actors = new Map();
  const items = new Map();
  const mkActor = (id, { isOwner = true, hp = 20 } = {}) => {
    const actor = { id, uuid: `Actor.${id}`, name: id, documentName: "Actor", isOwner, effects: [], items: [], hp: { value: hp, max: 20, label: "Health" } };
    actors.set(actor.uuid, actor);
    return actor;
  };
  const mkEffectItem = (name, over = {}) => {
    const item = { uuid: `Item.${name}`, name, img: "x.svg", _source: { flags: { [MOD]: { item: { ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION, kind: "effect", effect: { ...defaultEffect(), ...over } } } } } };
    items.set(item.uuid, item);
    return item;
  };
  const failing = { create: false, change: false };
  const handlers = new Map();
  const announced = [];
  const gateway = { updateFlag: vi.fn(async (ae, key, produce) => { ae._source.flags[MOD][key] = { ...produce(ae._source.flags[MOD][key]) }; return { ok: true }; }) };
  const runtime = createEffectRuntime({
    moduleId: MOD, gateway, journal: { record: vi.fn() }, logger: { warn: vi.fn(), error: vi.fn() },
    authority: { register: (op, fn) => handlers.set(op, fn), request: vi.fn(async (op, payload) => { try { return { ok: true, result: await handlers.get(op)({ payload, senderId: "player" }) }; } catch (e) { if (e instanceof AuthorityRejection) return { ok: false, error: "rejected", message: e.message }; throw e; } }) },
    docs: {
      fromUuid: async (uuid) => actors.get(uuid) ?? items.get(uuid) ?? null,
      effectsOf: (actor) => actor.effects,
      create: async (actor, data) => { if (failing.create) throw new Error("nope"); const ae = { id: `ae${++n}`, uuid: `${actor.uuid}.ae${n}`, parent: actor, _source: { flags: structuredClone(data.flags) }, name: data.name }; actor.effects.push(ae); return ae; },
      remove: async (ae) => { ae.parent.effects = ae.parent.effects.filter((e) => e !== ae); },
      update: async (ae, data) => { for (const [k, v] of Object.entries(data)) { const path = k.split("."); let o = ae._source; for (const p of path.slice(0, -1)) o = o[p]; o[path.at(-1)] = v; } },
      user: (id) => ({ id }),
      targetedActors: () => world.targets
    },
    resources: {
      get: (actor, id) => (id === "hp" ? { ...actor.hp } : null),
      change: async (actor, id, delta) => { if (failing.change) return { ok: false }; actor.hp.value += delta; return { ok: true }; }
    },
    roll: async (f) => ({ total: f === "2d6" ? 7 : 3 }),
    getUser: () => world.user, hasActiveGM: () => world.gm, playersRemoveHarmful: () => world.harmful, confirmOthers: () => world.confirm,
    now: () => 100, announce: (name, p) => announced.push([name, p.reason ?? p.action])
  });
  runtime.register();
  const world = { runtime, mkActor, mkEffectItem, items, failing, announced, gateway, handlers, user: { id: "player", isGM: false }, gm: true, harmful: false, targets: [], confirm: true };
  return world;
}

describe("applied effects: service (M5-6)", () => {
  it("applies with its payload, stacks, and removal fires the ending once (R19, R21, R25)", async () => {
    const w = world();
    const hero = w.mkActor("hero");
    const mark = w.mkEffectItem("Mark", { stack: { rule: "stack", max: 2 }, triggers: { ...defaultEffect().triggers, apply: { on: true, payloads: [drain("2d6", "dice")] }, remove: { on: true, payloads: [{ ...drain(1), op: "fill" }] } } });
    const a = await w.runtime.apply(hero, mark.uuid);
    expect(a).toMatchObject({ ok: true, action: "create", stacks: 1 });
    expect(a.lines[0]).toMatchObject({ kind: "resource", delta: -7, name: "Health" });
    expect(hero.hp.value).toBe(13);
    const b = await w.runtime.apply(hero, mark.uuid);
    expect(b).toMatchObject({ action: "update", stacks: 2, capped: false });
    expect((await w.runtime.apply(hero, mark.uuid)).capped).toBe(true);
    expect(hero.effects).toHaveLength(1);
    const [{ id }] = w.runtime.list(hero);
    const r = await w.runtime.remove(hero, id);
    expect(r.ok).toBe(true);
    expect(hero.effects).toHaveLength(0);
    expect(hero.hp.value).toBe(1);
    expect(w.announced.map((x) => x[0])).toEqual(["effectApplied", "effectApplied", "effectApplied", "effectRemoved"]);
  });
  it("a remove waits for an apply already planned on the same actor (one queue per actor)", async () => {
    const w = world();
    const hero = w.mkActor("hero");
    const mark = w.mkEffectItem("Mark", { stack: { rule: "stack", max: 3 } });
    await w.runtime.apply(hero, mark.uuid);
    const [{ id }] = w.runtime.list(hero);
    let release;
    const gate = new Promise((r) => { release = r; });
    const real = w.gateway.updateFlag.getMockImplementation();
    w.gateway.updateFlag.mockImplementationOnce(async (...args) => { await gate; return real(...args); });
    const applying = w.runtime.apply(hero, mark.uuid);
    await new Promise((r) => setTimeout(r, 0));
    const removing = w.runtime.remove(hero, id);
    await new Promise((r) => setTimeout(r, 0));
    expect(hero.effects).toHaveLength(1);
    release();
    expect(await applying).toMatchObject({ ok: true, action: "update", stacks: 2 });
    expect((await removing).ok).toBe(true);
    expect(hero.effects).toHaveLength(0);
  });
  it("a timed effect that runs out on a tick still ends (no wait on its own queue)", async () => {
    const w = world();
    const hero = w.mkActor("hero");
    const brief = w.mkEffectItem("Brief", { mode: "timed", turns: 1 });
    await w.runtime.apply(hero, brief.uuid);
    await w.runtime.tick(hero, "end", true);
    expect(hero.effects).toHaveLength(0);
  });
  it("a failed payload leaves no effect; a failed write runs no payload (I5)", async () => {
    const w = world();
    const hero = w.mkActor("hero");
    const mark = w.mkEffectItem("Mark", { triggers: { ...defaultEffect().triggers, apply: { on: true, payloads: [drain(5)] } } });
    w.failing.change = true;
    expect(await w.runtime.apply(hero, mark.uuid)).toEqual({ ok: false, reason: "failed" });
    expect(hero.effects).toHaveLength(0);
    w.failing.change = false;
    w.failing.create = true;
    expect((await w.runtime.apply(hero, mark.uuid)).ok).toBe(false);
    expect(hero.hp.value).toBe(20);
  });
  it("replace: the old one ends (its ending fires), the new one starts", async () => {
    const w = world();
    const hero = w.mkActor("hero");
    const mark = w.mkEffectItem("Mark", { stack: { rule: "replace", max: 1 }, triggers: { ...defaultEffect().triggers, remove: { on: true, payloads: [drain(2)] } } });
    await w.runtime.apply(hero, mark.uuid);
    const first = hero.effects[0];
    const again = await w.runtime.apply(hero, mark.uuid);
    expect(again.action).toBe("replace");
    expect(hero.effects).toHaveLength(1);
    expect(hero.effects[0]).not.toBe(first);
    expect(hero.hp.value).toBe(18);
  });
  it("harmful effects: a player cannot remove them unless the world allows; the GM can", async () => {
    const w = world();
    const hero = w.mkActor("hero");
    const curse = w.mkEffectItem("Curse", { nature: "harmful" });
    await w.runtime.apply(hero, curse.uuid);
    const [{ id }] = w.runtime.list(hero);
    expect(await w.runtime.remove(hero, id)).toEqual({ ok: false, reason: "not-allowed" });
    w.harmful = true;
    expect((await w.runtime.remove(hero, id)).ok).toBe(true);
  });
  it("on another actor: only through an item the sender owns that carries the effect (R20)", async () => {
    const w = world();
    // The world setting "apply without GM confirmation" is on in this test.
    w.confirm = false;
    const goblin = w.mkActor("goblin", { isOwner: false });
    const mark = w.mkEffectItem("Mark");
    const rules = { ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION, attached: [{ id: "a", uuid: mark.uuid, when: "use", target: "targeted" }] };
    const sword = { uuid: "Actor.hero.Item.sword", name: "Flame Brand", actor: { uuid: "Actor.hero" }, testUserPermission: () => true, _source: { flags: { [MOD]: { item: rules } } } };
    w.items.set(sword.uuid, sword);
    expect(await w.runtime.apply(goblin, mark.uuid)).toEqual({ ok: false, reason: "not-allowed" });
    w.targets = [];
    expect(await w.runtime.prepareUse(sword, rules)).toEqual({ ok: false, reason: "no-target" });
    w.targets = [goblin.uuid];
    w.gm = false;
    expect(await w.runtime.prepareUse(sword, rules)).toEqual({ ok: false, reason: "no-gm" });
    w.gm = true;
    const prep = await w.runtime.prepareUse(sword, rules);
    expect(prep.plan).toHaveLength(1);
    const run = await w.runtime.runUse(sword, prep.plan);
    expect(run.ok).toBe(true);
    expect(goblin.effects).toHaveLength(1);
    expect(goblin.effects[0]._source.flags[MOD].effect).toMatchObject({ via: "use", by: "player", source: { name: "Flame Brand" } });
    sword.testUserPermission = () => false;
    expect((await w.runtime.runUse(sword, prep.plan)).ok).toBe(false);
    await expect(w.handlers.get(APPLY_OPERATION)({ payload: { item: sword.uuid, attachment: "zzz", actor: goblin.uuid }, senderId: "player" })).rejects.toBeInstanceOf(AuthorityRejection);
  });
  it("on another actor it waits for the GM (owner 2026-11-12); on yourself it lands at once; a player can no longer apply directly", async () => {
    const w = world();
    const hero = w.mkActor("hero");
    const goblin = w.mkActor("goblin", { isOwner: false });
    const mark = w.mkEffectItem("Mark");
    mark._source.flags[MOD].item.effect.triggers.apply = { on: true, payloads: [{ kind: "resource", op: "drain", resource: "hp", amount: { mode: "dice", value: "2d6" }, label: "" }] };
    const rules = { ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION, attached: [{ id: "a", uuid: mark.uuid, when: "use", target: "targeted" }] };
    const sword = { uuid: "Actor.hero.Item.sword", name: "Flame Brand", actor: hero, testUserPermission: () => true, _source: { flags: { [MOD]: { item: rules } } } };
    w.items.set(sword.uuid, sword);
    w.targets = [goblin.uuid, hero.uuid];
    const prep = await w.runtime.prepareUse(sword, rules);
    const run = await w.runtime.runUse(sword, prep.plan);
    expect(run.ok).toBe(true);
    const [onGoblin, onMe] = run.results;
    expect(onGoblin).toMatchObject({ ok: true, pending: true, target: goblin.uuid, targetName: "goblin", item: sword.uuid, attachment: "a", name: "Mark" });
    expect(goblin.effects).toHaveLength(0);
    expect(goblin.hp.value).toBe(20);
    expect(onMe).toMatchObject({ ok: true });
    expect(hero.effects).toHaveLength(1);
    // A player cannot push it through the GM directly.
    expect(await w.runtime.apply(goblin, mark.uuid, { item: sword.uuid, attachment: "a" })).toMatchObject({ ok: false });
    expect(await w.runtime.confirm(onGoblin)).toEqual({ ok: false, reason: "not-allowed" });
    // The GM confirms: now it lands and its "when applied" damage is rolled.
    w.user = { id: "gm", isGM: true };
    const res = await w.runtime.confirm(onGoblin);
    expect(res).toMatchObject({ ok: true, action: "create" });
    expect(goblin.hp.value).toBe(13);
    expect(goblin.effects[0]._source.flags[MOD].effect).toMatchObject({ by: "player", source: { name: "Flame Brand" } });
  });
  it("a worn item's effect keeps only its lasting part: no one-time triggers on equip or unequip (owner 2026-11-12)", async () => {
    const w = world();
    const hero = w.mkActor("hero", { hp: 10 });
    const vigor = w.mkEffectItem("Vigor", { mode: "passive" });
    vigor._source.flags[MOD].item.effect.triggers.apply = { on: true, payloads: [{ kind: "resource", op: "fill", resource: "hp", amount: { mode: "flat", value: 5 }, label: "" }] };
    const rules = { ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION, attached: [{ id: "a", uuid: vigor.uuid, when: "equipped", target: "self" }] };
    const ring = { id: "ring", uuid: "Actor.hero.Item.ring", name: "Ring", _source: { system: { equipped: true, quantity: 1 }, flags: { [MOD]: { item: rules } } } };
    hero.items = [ring];
    for (let i = 0; i < 3; i++) {
      ring._source.system.equipped = true;
      await w.runtime.syncEquipped(hero);
      ring._source.system.equipped = false;
      await w.runtime.syncEquipped(hero);
    }
    expect(hero.hp.value).toBe(10);
    // The same effect dropped as a condition still heals when applied.
    await w.runtime.dropCondition(hero, vigor.uuid);
    expect(hero.hp.value).toBe(15);
  });
  it("worn items switch their effects on and off; two quick syncs never double them", async () => {
    const w = world();
    const hero = w.mkActor("hero");
    const aura = w.mkEffectItem("Aura", { mode: "passive" });
    const rules = { ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION, attached: [{ id: "a", uuid: aura.uuid, when: "equipped", target: "self" }] };
    const ring = { id: "ring", uuid: "Actor.hero.Item.ring", name: "Ring", _source: { system: { equipped: true, quantity: 1 }, flags: { [MOD]: { item: rules } } } };
    hero.items = [ring];
    const [x, y] = await Promise.all([w.runtime.syncEquipped(hero), w.runtime.syncEquipped(hero)]);
    expect(x.added + y.added).toBe(1);
    expect(hero.effects).toHaveLength(1);
    ring._source.system.equipped = false;
    expect(await w.runtime.syncEquipped(hero)).toMatchObject({ removed: 1 });
    expect(hero.effects).toHaveLength(0);
  });
  it("skills equipped in the Skills panel (and an equipped branch's moves) switch their effects on (board 57 A)", async () => {
    const w = world();
    const hero = w.mkActor("hero");
    const aura = w.mkEffectItem("Aura", { mode: "passive" });
    const rules = (kind) => ({ ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION, kind, attached: [{ id: "a", uuid: aura.uuid, when: "equipped", target: "self" }] });
    const skill = (id, kind, branchOf) => ({ id, uuid: `Actor.hero.Item.${id}`, name: id, _source: { system: {}, flags: { [MOD]: { item: rules(kind), skill: { schemaVersion: 1, source: `Item.${id}`, ...(branchOf ? { branchOf } : {}) } } } } });
    hero.items = [skill("fleet", "passive"), skill("fm", "branch"), skill("ball", "magic", "fm")];
    hero._source = { flags: { [MOD]: { skills: { schemaVersion: 1, equipped: [], passive: [], open: [] } } } };
    expect(await w.runtime.syncEquipped(hero)).toMatchObject({ added: 0 });
    hero._source.flags[MOD].skills = { schemaVersion: 1, equipped: ["fm"], passive: ["fleet"], open: [] };
    expect(await w.runtime.syncEquipped(hero)).toMatchObject({ added: 3 });
    hero._source.flags[MOD].skills = { schemaVersion: 1, equipped: [], passive: [], open: [] };
    expect(await w.runtime.syncEquipped(hero)).toMatchObject({ removed: 3 });
  });
  it("a dropped Effect item becomes a condition; a missing template is reported", async () => {
    const w = world();
    const hero = w.mkActor("hero");
    const rested = w.mkEffectItem("Rested", { mode: "permanent" });
    expect(await w.runtime.dropCondition(hero, rested.uuid)).toMatchObject({ ok: true, action: "create" });
    expect(w.runtime.list(hero)[0].instance).toMatchObject({ via: "condition", remaining: null });
    expect(await w.runtime.dropCondition(hero, "Item.gone")).toEqual({ ok: false, reason: "missing-effect" });
  });
});

describe("applied effects: turn ticks (M10-1)", () => {
  const timed = (over = {}) => ({ mode: "timed", turns: 2, countAt: "end", turnRule: "own", ...over });
  it("runs start-of-turn payloads per stack, counts down at its moment and expires once (effects ticks)", async () => {
    const w = world();
    w.user = { id: "gm", isGM: true };
    const hero = w.mkActor("hero");
    const burn = w.mkEffectItem("Burn", { ...timed(), triggers: { ...defaultEffect().triggers, start: { on: true, payloads: [drain(2)] }, remove: { on: true, payloads: [drain(1)] } } });
    await w.runtime.apply(hero, burn.uuid);
    await w.runtime.tick(hero, "start", true);
    expect(hero.hp.value).toBe(18);
    expect(w.runtime.list(hero)[0].instance.remaining).toBe(2);
    await w.runtime.tick(hero, "end", true);
    expect(w.runtime.list(hero)[0].instance.remaining).toBe(1);
    await w.runtime.tick(hero, "start", false);
    await w.runtime.tick(hero, "end", false);
    expect(hero.hp.value).toBe(18);
    const r = await w.runtime.tick(hero, "end", true);
    expect(r).toEqual([{ name: "Burn", lines: [], expired: true }]);
    expect(hero.effects).toHaveLength(0);
    expect(hero.hp.value).toBe(17);
  });
  it("an every-turn effect counts on anyone's turn; jumped turns only pass time", async () => {
    const w = world();
    w.user = { id: "gm", isGM: true };
    const hero = w.mkActor("hero");
    const fog = w.mkEffectItem("Fog", { ...timed({ turns: 5, turnRule: "every", countAt: "start" }), triggers: { ...defaultEffect().triggers, start: { on: true, payloads: [drain(1)] } } });
    await w.runtime.apply(hero, fog.uuid);
    await w.runtime.tick(hero, "start", false);
    expect(hero.hp.value).toBe(19);
    expect(w.runtime.list(hero)[0].instance.remaining).toBe(4);
    await w.runtime.tick(hero, "pass", false, { n: 0, all: 3 });
    expect(hero.hp.value).toBe(19);
    expect(w.runtime.list(hero)[0].instance.remaining).toBe(1);
    await w.runtime.tick(hero, "pass", false, { n: 0, all: 3 });
    expect(hero.effects).toHaveLength(0);
  });
  it("a tick waits for a take already running on the same actor (one queue per actor)", async () => {
    const w = world();
    w.user = { id: "gm", isGM: true };
    const hero = w.mkActor("hero");
    const burn = w.mkEffectItem("Burn", { ...timed(), stack: { rule: "stack", max: 3 } });
    await w.runtime.apply(hero, burn.uuid);
    await w.runtime.apply(hero, burn.uuid);
    const [{ id }] = w.runtime.list(hero);
    let release;
    const gate = new Promise((r) => { release = r; });
    const plain = w.gateway.updateFlag.getMockImplementation();
    w.gateway.updateFlag.mockImplementationOnce(async (...a) => { await gate; return plain(...a); });
    let ticked = false;
    const taking = w.runtime.takeStacks(hero, id, 1);
    const ticking = w.runtime.tick(hero, "end", true).then(() => { ticked = true; });
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(ticked).toBe(false);
    expect(w.runtime.list(hero)[0].instance.remaining).toBe(2);
    release();
    await Promise.all([taking, ticking]);
    expect(w.runtime.list(hero)[0].instance).toMatchObject({ stacks: 1, remaining: 1 });
  });
});

describe("stacks: service (board 68)", () => {
  const counter = (c) => ({ kind: "stack", mode: "timed", turns: 2, countAt: "end", turnRule: "own", counter: { max: 3, timers: "each", again: "keep", atMax: "ignore", into: null, consume: true, does: false, ...c } });

  it("gives several at once, and one more at the max turns it into another (consumed)", async () => {
    const w = world();
    const boss = w.mkActor("boss");
    const severe = w.mkEffectItem("Severe", { kind: "stack", mode: "permanent", counter: { max: 0, timers: "none", again: "keep", atMax: "ignore", into: null, consume: true, does: false } });
    const bleed = w.mkEffectItem("Bleed", counter({ atMax: "turn", into: { uuid: severe.uuid, count: 1 } }));
    w.user = { id: "gm", isGM: true };
    expect(await w.runtime.apply(boss, bleed.uuid, { count: 2 })).toMatchObject({ ok: true, action: "create", stacks: 2, added: 2 });
    expect(await w.runtime.apply(boss, bleed.uuid)).toMatchObject({ stacks: 3, added: 1 });
    const r = await w.runtime.apply(boss, bleed.uuid);
    expect(r.turned).toMatchObject({ name: "Severe", stacks: 1 });
    expect(w.runtime.list(boss).map((x) => [x.instance.name, x.instance.stacks])).toEqual([["Severe", 1]]);
    expect(w.announced.some(([n]) => n === "effectTransformed")).toBe(true);
  });

  it("ignores more at the max without writing; stacks are taken off, the effect ends at zero", async () => {
    const w = world();
    const hero = w.mkActor("hero");
    const combo = w.mkEffectItem("Combo", counter({ max: 5, timers: "none" }));
    await w.runtime.apply(hero, combo.uuid, { count: 5 });
    expect(await w.runtime.apply(hero, combo.uuid)).toMatchObject({ ok: true, action: "same", capped: true, added: 0 });
    const [{ id }] = w.runtime.list(hero);
    expect(await w.runtime.takeStacks(hero, id, 2)).toEqual({ ok: true, stacks: 3 });
    expect(await w.runtime.takeStacks(hero, id, 9, { force: true })).toEqual({ ok: true, stacks: 0 });
    expect(w.runtime.list(hero)).toEqual([]);
  });

  it("each stack's own timer: one falls off at its turn end, the rest stay", async () => {
    const w = world();
    const hero = w.mkActor("hero");
    const poison = w.mkEffectItem("Poison", counter({ max: 5, timers: "each" }));
    await w.runtime.apply(hero, poison.uuid);
    const [{ id }] = w.runtime.list(hero);
    hero.effects[0]._source.flags[MOD].effect.timers = [1, 2];
    hero.effects[0]._source.flags[MOD].effect.stacks = 2;
    await w.runtime.tick(hero, "end", true);
    expect(w.runtime.list(hero)[0].instance).toMatchObject({ stacks: 1, timers: [1] });
    await w.runtime.tick(hero, "end", true);
    expect(w.runtime.list(hero).find((x) => x.id === id)).toBeUndefined();
  });
});

describe("GM Shortcut overrides (board 67)", () => {
  it("one application may last longer and refresh running timers; the template is unchanged", async () => {
    const w = world();
    const boss = w.mkActor("boss");
    const bleed = w.mkEffectItem("Bleed", { kind: "stack", mode: "timed", turns: 2, countAt: "end", turnRule: "own", counter: { max: 3, timers: "shared", again: "keep", atMax: "ignore", into: null, consume: true, does: false } });
    const r = await w.runtime.apply(boss, bleed.uuid, { count: 2, turns: 5 });
    expect(r).toMatchObject({ ok: true, stacks: 2, turns: 5 });
    boss.effects[0]._source.flags[MOD].effect.remaining = 1;
    const again = await w.runtime.apply(boss, bleed.uuid, { again: "refresh" });
    expect(again).toMatchObject({ stacks: 3, turns: 2 });
    expect(bleed._source.flags[MOD].item.effect.turns).toBe(2);
  });
});

describe("stack rules: service (board 68)", () => {
  const stackOf = (c, rules) => ({ kind: "stack", mode: "permanent", turns: 1, countAt: "end", turnRule: "own", counter: { max: 5, timers: "none", again: "keep", atMax: "ignore", into: null, consume: true, does: false, ...c }, rules });
  const drainHp = (n) => ({ kind: "resource", op: "drain", resource: "hp", amount: { mode: "flat", value: n } });

  it("each time it reaches 3: damage on the actor, the rule is announced", async () => {
    const w = world();
    const boss = w.mkActor("boss");
    const bleed = w.mkEffectItem("Bleed", stackOf({ max: 3 }, [{ id: "r", when: { kind: "reaches", n: 3, mode: "every" }, do: [drainHp(4)] }]));
    await w.runtime.apply(boss, bleed.uuid, { count: 2 });
    expect(boss.hp.value).toBe(20);
    await w.runtime.apply(boss, bleed.uuid);
    expect(boss.hp.value).toBe(16);
    expect(w.announced.some(([n]) => n === "effectRule")).toBe(true);
  });

  it("Rage: at 3 or more a buff is on; spending stacks below 3 takes it off", async () => {
    const w = world();
    const hero = w.mkActor("hero");
    const buff = w.mkEffectItem("Fury", { mode: "permanent" });
    const rage = w.mkEffectItem("Rage", stackOf({}, [{ id: "r", when: { kind: "reaches", n: 3, mode: "while" }, do: [{ kind: "give", uuid: buff.uuid, count: 1 }] }]));
    await w.runtime.apply(hero, rage.uuid, { count: 3 });
    expect(w.runtime.list(hero).map((x) => x.instance.name).sort()).toEqual(["Fury", "Rage"]);
    const id = w.runtime.list(hero).find((x) => x.instance.name === "Rage").id;
    await w.runtime.takeStacks(hero, id, 2, { force: true });
    expect(w.runtime.list(hero).map((x) => x.instance.name)).toEqual(["Rage"]);
  });

  it("takes damage / its turn ends: the matching rules run", async () => {
    const w = world();
    const hero = w.mkActor("hero");
    const thorns = w.mkEffectItem("Thorns", stackOf({}, [{ id: "a", when: { kind: "damaged" }, do: [drainHp(1)] }, { id: "b", when: { kind: "turnEnd" }, do: [drainHp(2)] }]));
    await w.runtime.apply(hero, thorns.uuid);
    await w.runtime.react(hero, "damaged");
    expect(hero.hp.value).toBe(19);
    await w.runtime.react(hero, "healed");
    expect(hero.hp.value).toBe(19);
    await w.runtime.tick(hero, "end", true);
    expect(hero.hp.value).toBe(17);
    await w.runtime.tick(hero, "end", false);
    expect(hero.hp.value).toBe(17);
  });

  it("a turn rule that takes a stack is not undone by the same turn's countdown", async () => {
    const w = world();
    const hero = w.mkActor("hero");
    const fade = w.mkEffectItem("Fade", { ...stackOf({ timers: "each" }, [{ id: "t", when: { kind: "turnEnd" }, do: [{ kind: "take", n: 1 }] }]), mode: "timed", turns: 3 });
    await w.runtime.apply(hero, fade.uuid, { count: 3 });
    await w.runtime.tick(hero, "end", true);
    expect(w.runtime.list(hero)[0].instance).toMatchObject({ stacks: 2, timers: [2, 2] });
  });

  it("an effect a turn rule removed earlier in the same tick does not tick (its damage never lands)", async () => {
    const w = world();
    const hero = w.mkActor("hero");
    const poison = w.mkEffectItem("Poison", { mode: "timed", turns: 3, countAt: "end", triggers: { ...defaultEffect().triggers, end: { on: true, payloads: [drain(5)] } } });
    const cleanse = w.mkEffectItem("Cleanse", stackOf({}, [{ id: "c", when: { kind: "turnEnd" }, do: [{ kind: "remove", uuid: poison.uuid }] }]));
    await w.runtime.apply(hero, cleanse.uuid);
    await w.runtime.apply(hero, poison.uuid);
    await w.runtime.tick(hero, "end", true);
    expect(w.runtime.list(hero).map((x) => x.instance.name)).toEqual(["Cleanse"]);
    expect(hero.hp.value).toBe(20);
  });
});
