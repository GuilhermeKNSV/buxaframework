import { describe, it, expect, vi } from "vitest";

vi.mock("../src/ui/combat/boss-showcase.mjs", () => ({ playShowcase: vi.fn(async () => {}) }));
vi.mock("../src/core/looks/looks.mjs", async (orig) => ({ ...(await orig()), showcaseOf: () => ({ img: "", fit: {}, subtitle: "", music: { src: "boss.ogg" }, duck: "quiet", after: "end" }) }));

const { createShowcaseRun } = await import("../src/ui/combat/showcase-run.mjs");

describe("boss showcase music and deleted combats", () => {
  it("deleting another encounter keeps the boss music; deleting the boss's combat stops it", async () => {
    const hooks = {};
    const music = { start: vi.fn(), stop: vi.fn(), release: vi.fn(), active: () => true };
    const env = {
      game: { user: { isActiveGM: false }, i18n: { localize: (k) => k } },
      document: { documentElement: { classList: { contains: () => true } } },
      Hooks: { on: (n, f) => { hooks[n] = f; } }, setTimeout
    };
    const run = createShowcaseRun({ env, gateway: {}, music });
    run.start();
    const boss = { id: "c1", name: "Dragon", actor: { type: "npc", img: "", _source: { flags: {} } }, _source: { flags: { buxaframework: { showcase: { schemaVersion: 1, on: true } } } } };
    const fight = { started: true, combatant: boss, combatants: new Map([["c1", boss]]) };
    hooks.combatTurnChange(fight);
    await Promise.resolve();
    expect(music.start).toHaveBeenCalled();
    hooks.deleteCombat({ combatants: new Map() });
    expect(music.stop).not.toHaveBeenCalled();
    hooks.deleteCombat(fight);
    expect(music.stop).toHaveBeenCalledWith(true);
  });
});
