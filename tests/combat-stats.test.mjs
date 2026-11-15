import { describe, it, expect, vi } from "vitest";
import { damageReductionOf, reduceDamageUpdates } from "../src/core/progression/combat-stats.mjs";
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
});
