import { describe, it, expect, vi } from "vitest";
import { damageReductionOf, reduceDamageUpdates } from "../src/core/progression/combat-stats.mjs";
import { createDnd5eProgression } from "../src/integrations/dnd5e-progression.mjs";
import { defaultProgressionConfig } from "../src/core/progression/config.mjs";

const upd = (hp) => ({ "system.attributes.hp.temp": hp.temp, "system.attributes.hp.tempmax": 0, "system.attributes.hp.value": hp.value });

describe("damage reduction (R34)", () => {
  it("base plus item bonuses, never negative", () => {
    expect(damageReductionOf(3, [{ mode: "flat", value: 2, discovery: "revealed" }])).toBe(5);
    expect(damageReductionOf(-4)).toBe(0);
  });
  it("takes DR off one hit, temp HP first; healing untouched", () => {
    const hp = { value: 20, temp: 2 };
    expect(reduceDamageUpdates({ amount: 10, dr: 3, hp, updates: upd(hp) })).toMatchObject({ "system.attributes.hp.temp": 0, "system.attributes.hp.value": 15 });
    expect(reduceDamageUpdates({ amount: 2, dr: 5, hp, updates: upd(hp) })).toMatchObject({ "system.attributes.hp.temp": 2, "system.attributes.hp.value": 20 });
    expect(reduceDamageUpdates({ amount: -5, dr: 3, hp, updates: upd(hp) })).toBeNull();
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
