import { describe, it, expect, vi } from "vitest";
import { damageReductionOf, reduceDamageUpdates, damageAfter } from "../src/core/progression/combat-stats.mjs";
import { createDnd5eProgression } from "../src/integrations/dnd5e-progression.mjs";
import { defaultProgressionConfig } from "../src/core/progression/config.mjs";

// The updates dnd5e's applyDamage builds for `amount` (temp HP first), before the preApplyDamage hook.
const upd = (hp, amount = 0) => {
  const dt = amount > 0 ? Math.min(hp.temp, amount) : 0;
  return { "system.attributes.hp.temp": hp.temp - dt, "system.attributes.hp.tempmax": 0, "system.attributes.hp.value": hp.value - (amount - dt) };
};

describe("damage reduction (R34)", () => {
  it("base plus item bonuses, never negative", () => {
    expect(damageReductionOf(3, [{ mode: "flat", value: 2, discovery: "revealed" }])).toBe(5);
    expect(damageReductionOf(-4)).toBe(0);
  });
  it("takes DR off one hit, temp HP first; healing untouched", () => {
    const hp = { value: 20, temp: 2 };
    expect(reduceDamageUpdates({ amount: 10, dr: 3, hp, updates: upd(hp, 10) })).toMatchObject({ "system.attributes.hp.temp": 0, "system.attributes.hp.value": 15 });
    expect(reduceDamageUpdates({ amount: 2, dr: 5, hp, updates: upd(hp, 2) })).toMatchObject({ "system.attributes.hp.temp": 2, "system.attributes.hp.value": 20 });
    expect(reduceDamageUpdates({ amount: -5, dr: 3, hp, updates: upd(hp) })).toBeNull();
  });
  it("temp HP granted in the same application (dnd5e raises updates.temp to it) is kept", () => {
    const hp = { value: 20, temp: 0 };
    // dnd5e: damage 10 and a grant of 8 temp HP → updates.temp = 8, value 10.
    const updates = { "system.attributes.hp.temp": 8, "system.attributes.hp.tempmax": 0, "system.attributes.hp.value": 10 };
    expect(reduceDamageUpdates({ amount: 10, dr: 3, hp, updates })).toMatchObject({ "system.attributes.hp.temp": 8, "system.attributes.hp.value": 13 });
  });
});

describe("dnd5e hooks", () => {
  const cfg = defaultProgressionConfig();
  cfg.otherStats = { damageReduction: { enabled: true, resourceId: "hp" }, initiative: { enabled: true, attributeId: "dex" } };
  const progression = { bonusFor: () => [], state: () => ({ attributes: { dex: { modifier: 3 } } }) };
  const link = createDnd5eProgression({ env: {}, progression, getConfig: () => cfg, logger: { error: vi.fn() } });
  it("rewrites the pending dnd5e HP update", () => {
    const actor = { _source: { flags: { buxaframework: { otherStats: { damageReduction: 4 } } } }, system: { attributes: { hp: { value: 30, temp: 0 } } } };
    const updates = upd({ value: 20, temp: 0 });
    link.onPreApplyDamage(actor, 10, updates);
    expect(updates["system.attributes.hp.value"]).toBe(24);
  });
  it("adds the initiative attribute modifier to the real roll (R68)", () => {
    const rollConfig = { parts: ["1"], data: {} };
    link.onInitiative({}, rollConfig);
    expect(rollConfig.parts).toContain("@buxaInitiative");
    expect(rollConfig.data.buxaInitiative).toBe(3);
  });
  it("replaces dnd5e's ability modifier instead of adding on top of it (owner 2026-12-05)", () => {
    const rollConfig = { parts: ["@mod", "@prof"], data: { mod: 7, prof: 2 } };
    link.onInitiative({}, rollConfig);
    expect(rollConfig.parts).toEqual(["@prof", "@buxaInitiative"]);
  });
  it("an initiative formula that overflows to infinity counts as 0", () => {
    const c = defaultProgressionConfig();
    c.otherStats = { damageReduction: { enabled: false, resourceId: "hp" }, initiative: { enabled: true, source: "formula", formula: "{a:vel} * {a:vel}" } };
    const prog = { bonusFor: () => [], state: () => ({ attributes: {} }), diceStats: () => ({ formula: { resolve: () => 1e308 } }) };
    const l = createDnd5eProgression({ env: {}, progression: prog, getConfig: () => c, logger: { error: vi.fn() } });
    const rollConfig = { parts: ["@mod"], data: {} };
    l.onInitiative({}, rollConfig);
    expect(rollConfig.parts).toEqual([]);
    expect(rollConfig.data.buxaInitiative).toBeUndefined();
  });
});

describe("damage dealt % and damage taken % (board 68 spec)", () => {
  it("percents first (added together), then flat reduction; floor; never negative; healing untouched", () => {
    expect(damageAfter({ amount: 20, dealtPct: 10 })).toBe(22);
    expect(damageAfter({ amount: 20, dealtPct: 10, takenPct: 25 })).toBe(27);
    expect(damageAfter({ amount: 10, takenPct: -50, dr: 2 })).toBe(3);
    expect(damageAfter({ amount: 10, dealtPct: -300 })).toBe(0);
    expect(damageAfter({ amount: -5, dealtPct: 50 })).toBe(-5);
  });
  it("the hook reads the attacker from the damage card and the target's own taken %", () => {
    const cfg = defaultProgressionConfig();
    const attacker = { id: "atk" };
    const bonusFor = (a, kind, key) => (a === attacker && key === "damageDealt" ? [{ mode: "flat", value: 50 }] : a !== attacker && key === "damageTaken" ? [{ mode: "flat", value: 50 }] : []);
    const link = createDnd5eProgression({ env: {}, progression: { bonusFor, state: () => ({ attributes: {} }) }, getConfig: () => cfg, logger: { error: vi.fn() } });
    const target = { _source: {}, system: { attributes: { hp: { value: 50, temp: 0 } } } };
    const updates = upd({ value: 50, temp: 0 }, 10);
    link.onPreApplyDamage(target, 10, updates, { originatingMessage: { speakerActor: attacker } });
    expect(updates["system.attributes.hp.value"]).toBe(30);
    const plain = upd({ value: 50, temp: 0 }, 10);
    link.onPreApplyDamage(target, 10, plain, {});
    expect(plain["system.attributes.hp.value"]).toBe(35);
  });
});
