import { describe, it, expect } from "vitest";
import { fxEventFrom, validFxEvent, createSeen } from "../src/core/progression/fx-event.mjs";
import { defaultProgressionConfig } from "../src/core/progression/config.mjs";

const cfg = defaultProgressionConfig();
const base = { actorUuid: "Actor.a", sceneId: "s", rev: 3, cfg };

describe("scene FX events (R38-R43)", () => {
  it("level up plays, level down does not; ids are stable per write", () => {
    const up = fxEventFrom({ ...base, action: "progression-level", result: { from: 4, to: 5 } });
    expect(up).toMatchObject({ id: "Actor.a:level:3", type: "level", value: 5 });
    expect(fxEventFrom({ ...base, action: "progression-level", result: { from: 5, to: 4 } })).toBeNull();
  });
  it("rebirth uses the new tier's rarity and only REBIRTH + the attribute name (R41)", () => {
    const ev = fxEventFrom({ ...base, action: "progression-rebirth", result: { tier: 2, attribute: "wis" }, attrLabel: "Wisdom" });
    expect(ev).toMatchObject({ type: "rebirth", name: "Wisdom", rarity: cfg.rebirthTiers[1].rarity });
  });
  it("turning an effect off in settings stops it", () => {
    const off = { ...cfg, fx: { ...cfg.fx, levelUp: false } };
    expect(fxEventFrom({ ...base, cfg: off, action: "progression-level", result: { from: 1, to: 2 } })).toBeNull();
  });
  it("socket payloads are validated; each id plays once (R42)", () => {
    const ev = fxEventFrom({ ...base, action: "progression-level", result: { from: 1, to: 2 } });
    expect(validFxEvent(ev)).toBe(true);
    expect(validFxEvent({ ...ev, rarity: "homebrew" })).toBe(false);
    expect(validFxEvent({ ...ev, name: "x".repeat(61) })).toBe(false);
    const seen = createSeen(2);
    expect([seen("a"), seen("a"), seen("b"), seen("c"), seen("a")]).toEqual([true, false, true, true, true]);
  });
});
