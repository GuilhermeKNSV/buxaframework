import { describe, it, expect, vi } from "vitest";
import { battleEntries } from "../src/ui/directory/battle-menu.mjs";

function world({ gm = true, combat = null, tokens = [] } = {}) {
  const scene = { id: "s1" };
  const actor = { id: "a1", name: "Aria", getActiveTokens: () => tokens.map((t) => ({ ...t, parent: scene })) };
  const created = [];
  const madeCombat = { combatants: [], createEmbeddedDocuments: vi.fn(async (_t, data) => created.push(...data)) };
  const env = {
    game: { user: { isGM: gm }, combats: { viewed: combat }, i18n: { localize: (k) => k, format: (k, d) => `${k}:${d.name}` } },
    canvas: { scene },
    CONFIG: { Token: { documentClass: { createCombatants: vi.fn(async () => []) } }, Combat: { documentClass: { create: vi.fn(async () => madeCombat) } } }
  };
  const notify = vi.fn();
  const [addE, removeE] = battleEntries({ env, notify })(() => actor);
  return { env, actor, addE, removeE, created, notify };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("Actors right-click: battle (owner 2026-11-29)", () => {
  it("GM only; Add shows when out of battle, Remove when in", () => {
    expect(world({ gm: false }).addE.visible()).toBe(false);
    expect(world().addE.visible()).toBe(true);
    const inIt = world({ combat: { combatants: [{ actorId: "a1" }] } });
    expect([inIt.addE.visible(), inIt.removeE.visible()]).toEqual([false, true]);
  });
  it("its tokens on the scene join; with none, the actor joins on its own (a combat is started)", async () => {
    const withToken = world({ tokens: [{ id: "t1" }] });
    withToken.addE.onClick(null, null);
    await flush();
    expect(withToken.env.CONFIG.Token.documentClass.createCombatants).toHaveBeenCalled();
    const alone = world();
    alone.addE.onClick(null, null);
    await flush();
    expect(alone.env.CONFIG.Combat.documentClass.create).toHaveBeenCalled();
    expect(alone.created).toEqual([{ actorId: "a1", hidden: false }]);
    expect(alone.notify).toHaveBeenCalledWith("BUXA.Dir.Ctx.Added:Aria");
  });
  it("Remove takes all of the actor's combatants out", async () => {
    const del = vi.fn(async () => []);
    const w = world({ combat: { combatants: [{ id: "c1", actorId: "a1" }, { id: "c2", actorId: "b" }], deleteEmbeddedDocuments: del } });
    w.removeE.onClick(null, null);
    await flush();
    expect(del).toHaveBeenCalledWith("Combatant", ["c1"]);
  });
});
