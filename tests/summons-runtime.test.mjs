import { describe, it, expect } from "vitest";
import { setupSummons } from "../src/ui/summons/summons-setup.mjs";

const M = "buxaframework";
const tick = () => new Promise((r) => setTimeout(r, 0));

function world() {
  const hooks = {};
  const rows = [];
  const pending = [];
  const effects = {
    apply: (actor) => new Promise((res) => pending.push(() => { rows.push({ id: `e${rows.length}`, actor, instance: { source: { aura: "s1:a1" } } }); res({ ok: true }); })),
    list: (actor) => rows.filter((r) => r.actor === actor),
    remove: async (actor, id) => { rows.splice(rows.findIndex((r) => r.id === id), 1); }
  };
  const tokens = [];
  tokens.get = (id) => tokens.find((t) => t.id === id);
  const scene = { id: "S", tokens, grid: { size: 100 } };
  const summonActor = { uuid: "Actor.sum", items: [], _source: { flags: { [M]: { summon: { schemaVersion: 1, auras: [{ id: "a1", range: 1, who: "everyone", effect: "Item.fx", how: "inside" }] } } } } };
  const heroActor = { uuid: "Actor.hero", items: [], _source: { flags: {} } };
  tokens.push({ id: "s1", name: "Wolf", x: 0, y: 0, width: 1, height: 1, parent: scene, disposition: 1, actor: summonActor, _source: { flags: { [M]: { summoned: { schemaVersion: 1, by: "Actor.owner" } } } } });
  const hero = { id: "h1", name: "Hero", x: 100, y: 0, width: 1, height: 1, parent: scene, disposition: 1, actor: heroActor, _source: { flags: {} } };
  tokens.push(hero);
  const env = {
    document: {}, console: { warn() {} },
    game: { user: { isActiveGM: true, isGM: true }, users: {}, actors: { get: () => null }, i18n: { localize: (k) => k, format: (k) => k } },
    foundry: { utils: { fromUuidSync: () => null } },
    canvas: { scene },
    Hooks: { on: (h, fn) => { hooks[h] = fn; }, once: () => {} }
  };
  const api = setupSummons({ env, authority: null, itemUse: null, progression: { state: () => ({}) }, effects });
  return { api, hooks, scene, hero, rows, pending, env };
}

describe("summon auras: one refresh at a time (bug hunt 2026-12-06)", () => {
  it("a token that steps in then out while the effect is still being given ends without it", async () => {
    const w = world();
    const first = w.api.refreshAuras(w.scene);
    await tick();
    expect(w.pending).toHaveLength(1);
    w.hero.x = 1000;
    const second = w.api.refreshAuras(w.scene);
    w.pending.shift()();
    await Promise.all([first, second]);
    expect(w.rows).toHaveLength(0);
  });
});
