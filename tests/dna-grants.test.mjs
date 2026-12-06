// ADR 0017 phase 2 (owner brief §8, §11, §13): items and skills give, evolve and lend DNA.
import { describe, it, expect } from "vitest";
import { addSource, endSources, tickTurns, wantedHeld, heldNow, evolveIn, validateDnaGrants } from "../src/core/dna/grants.mjs";
import { readDna, setActive, DNA_VERSION } from "../src/core/dna/dna.mjs";

const wolfRules = { kind: "dna", dna: { fields: ["race", "subrace"] } };
const humanRules = { kind: "dna", dna: { fields: ["race"] } };
const start = () => {
  const d = readDna({ schemaVersion: DNA_VERSION });
  const r = setActive({ ...d, sources: { human: [{ id: "g1", kind: "gm" }] } }, "race", "human", { rulesOf: () => humanRules });
  return r.dna;
};

describe("DNA grants", () => {
  it("a temporary Werewolf replaces Human and gives it back when it ends (Example C)", () => {
    let { dna, activated } = addSource(start(), "wolf", { id: "t1", kind: "timed", left: 3 }, { dnaRules: wolfRules, fieldIds: ["race", "subrace"], grant: { activate: "replace", field: "race" } });
    expect(activated).toBe("race");
    expect(dna.active.race).toBe("wolf");
    for (let i = 0; i < 2; i++) { const t = tickTurns(dna); dna = t.dna; expect(t.ended).toEqual([]); }
    const t = tickTurns(dna);
    expect(t.ended).toEqual(["t1"]);
    const e = endSources(t.dna, t.ended, ["human", "wolf"]);
    expect(e.dna.active.race).toBe("human");
    expect(e.removeIds).toEqual(["wolf"]);
    expect(e.restored).toEqual([{ field: "race", itemId: "human" }]);
  });
  it("a ring lending Vampire never removes a Vampire owned for good (§13)", () => {
    let { dna } = addSource(start(), "vamp", { id: "perm", kind: "permanent" }, { dnaRules: wolfRules, fieldIds: ["race"], grant: { activate: "no" } });
    ({ dna } = addSource(dna, "vamp", { id: "ring:g", kind: "item", from: "ring:g" }, { dnaRules: wolfRules, fieldIds: ["race"], grant: { activate: "no" } }));
    const e = endSources(dna, ["ring:g"], ["human", "vamp"]);
    expect(e.removeIds).toEqual([]);
    expect(e.dna.sources.vamp.map((s) => s.id)).toEqual(["perm"]);
  });
  it("'if empty' does not push out what is active; while-worn sources follow worn items", () => {
    const { activated } = addSource(start(), "wolf", { id: "x", kind: "item" }, { dnaRules: wolfRules, fieldIds: ["race"], grant: { activate: "empty", field: "race" } });
    expect(activated).toBeNull();
    const items = [{ id: "ring", quantity: 1, equipped: false, rules: { dnaGrants: [{ id: "g", dna: "Item.v", mode: "give", lasts: "equipped" }] } },
      { id: "claw", quantity: 1, equipped: false, rules: { dnaGrants: [{ id: "g", dna: "Item.w", mode: "give", lasts: "carried" }, { id: "u", dna: "Item.w", mode: "give", lasts: "permanent" }] } }];
    expect(wantedHeld(items).map((w) => w.sourceId)).toEqual(["claw:g"]);
    expect([...heldNow({ sources: { w: [{ id: "claw:g", kind: "item" }, { id: "p", kind: "permanent" }] } }).keys()]).toEqual(["claw:g"]);
  });
  it("evolve keeps the fields and sources of the DNA it grows out of (Example B)", () => {
    const d = { ...start(), sources: { human: [{ id: "g1", kind: "gm" }] } };
    const r = evolveIn(d, ["human"], (id) => ({ human: "Item.semi" })[id], "Item.semi", "wolf");
    expect(r.oldId).toBe("human");
    expect(r.dna.active.race).toBe("wolf");
    expect(r.dna.sources.wolf.map((s) => s.id)).toEqual(["g1"]);
    expect(evolveIn(d, ["human"], () => "Item.other", "Item.semi", "wolf")).toBeNull();
  });
  it("rules are checked in words", () => {
    const errs = [];
    validateDnaGrants({ dnaGrants: [{ id: "a", dna: "Item.w", mode: "evolve", lasts: "turns", turns: 0 }] }, (f, m) => errs.push(`${f}: ${m}`));
    expect(errs).toEqual(expect.arrayContaining(["dnaGrants.0.from: pick the DNA it evolves from", "dnaGrants.0.lasts: an evolution is for good", "dnaGrants.0.turns: 1 to 99 turns"]));
  });
});

import { createDnaService } from "../src/services/dna.mjs";
import { defaultItemRules, ITEM_RULES_VERSION } from "../src/core/items/rules.mjs";
const R = (o) => ({ ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION, ...o });
import { buildDnaGrantsView, dnaGrantEdit } from "../src/ui/apps/dna-grant-config.mjs";

const M = "buxaframework";
function world() {
  const docs = {
    "Item.human": { uuid: "Item.human", name: "Human", flags: { kind: "dna", rarity: "common", dna: { fields: ["race"] } } },
    "Item.wolf": { uuid: "Item.wolf", name: "Werewolf", flags: { kind: "dna", rarity: "epic", dna: { fields: ["race"] } } },
    "Item.semi": { uuid: "Item.semi", name: "Semi-Werewolf", flags: { kind: "dna", rarity: "rare", dna: { fields: ["race"] } } }
  };
  for (const d of Object.values(docs)) { d._source = { flags: { [M]: { item: R(d.flags) } } }; d.toObject = () => ({ name: d.name, _source: null, flags: structuredClone(d._source.flags) }); }
  let n = 0;
  // Like Foundry's Collection: a Map whose iteration gives the documents.
  const items = new (class extends Map { *[Symbol.iterator]() { yield* this.values(); } })();
  const add = (data) => { const id = `i${++n}`; const it = { id, name: data.name, _source: { flags: data.flags, system: data.system ?? {} } }; items.set(id, it); return it; };
  const actor = { uuid: "Actor.a", type: "character", name: "Aria", _source: { flags: { [M]: {} } }, items };
  const gateway = { updateFlag: async (doc, key, produce) => { doc._source.flags[M][key] = produce(doc._source.flags[M][key]); return { ok: true }; } };
  const svc = createDnaService({ gateway, moduleId: M, getFieldIds: () => ["race"], resolve: async (u) => docs[u] ?? null,
    docs: { create: async (_a, list) => list.map(add), remove: async (_a, ids) => ids.forEach((id) => items.delete(id)) } });
  return { actor, svc, add, items };
}
const flag = (actor) => actor._source.flags[M].dna;

describe("DNA service", () => {
  it("a skill lends Werewolf for 2 turns; then it wears off and Human comes back (Example C)", async () => {
    const { actor, svc, add } = world();
    const human = (await svc.ensureOwned(actor, "Item.human")).item;
    actor._source.flags[M].dna = { schemaVersion: 1, active: { race: human.id }, sources: { [human.id]: [{ id: "g", kind: "gm" }] } };
    const skill = add({ name: "Moon Howl", flags: { [M]: { item: R({ kind: "magic" }) } } });
    skill.actor = actor;
    skill.uuid = "Actor.a.Item.s";
    const r = await svc.use(skill, { dnaGrants: [{ id: "x", dna: "Item.wolf", mode: "give", lasts: "turns", turns: 2, activate: "replace", field: "race" }] });
    expect(r.gained[0]).toMatchObject({ name: "Werewolf", turns: 2, field: "race" });
    const wolfId = flag(actor).active.race;
    expect(actor.items.get(wolfId).name).toBe("Werewolf");
    expect((await svc.tick(actor)).ended).toEqual([]);
    const end = await svc.tick(actor);
    expect(end.ended).toEqual(["Werewolf"]);
    expect(flag(actor).active.race).toBe(human.id);
    expect(actor.items.get(wolfId)).toBeUndefined();
  });
  it("a ring gives Werewolf while worn; taking it off takes it away; using the same DNA twice never makes a copy", async () => {
    const { actor, svc, add, items } = world();
    const ring = add({ name: "Ring", flags: { [M]: { item: R({ kind: "item", dnaGrants: [{ id: "g", dna: "Item.wolf", mode: "give", lasts: "equipped", activate: "no" }] }) } }, system: { equipped: true, quantity: 1 } });
    expect((await svc.sync(actor)).gained.map((g) => g.name)).toEqual(["Werewolf"]);
    await svc.sync(actor);
    expect([...items.values()].filter((i) => i.name === "Werewolf").length).toBe(1);
    ring._source.system.equipped = false;
    expect((await svc.sync(actor)).ended).toEqual(["Werewolf"]);
  });
  it("a worn grant ending never removes a DNA owned before with no source recorded", async () => {
    const { actor, svc, add, items } = world();
    const wolf = (await svc.ensureOwned(actor, "Item.wolf")).item;
    actor._source.flags[M].dna = { schemaVersion: 1, active: {}, sources: {} };
    const ring = add({ name: "Ring", flags: { [M]: { item: R({ kind: "item", dnaGrants: [{ id: "g", dna: "Item.wolf", mode: "give", lasts: "equipped", activate: "no" }] }) } }, system: { equipped: true, quantity: 1 } });
    await svc.sync(actor);
    expect(flag(actor).sources[wolf.id].map((s) => s.kind).sort()).toEqual(["item", "permanent"]);
    ring._source.system.equipped = false;
    await svc.sync(actor);
    expect(items.get(wolf.id)?.name).toBe("Werewolf");
    expect(flag(actor).sources[wolf.id]).toEqual([{ id: `own${wolf.id}`, kind: "permanent" }]);
  });
  it("evolve Semi-Werewolf into Werewolf keeps its field (Example B); nothing happens without it", async () => {
    const { actor, svc, add } = world();
    const semi = (await svc.ensureOwned(actor, "Item.semi")).item;
    actor._source.flags[M].dna = { schemaVersion: 1, active: { race: semi.id }, sources: { [semi.id]: [{ id: "g", kind: "gm" }] } };
    const claw = add({ name: "Werewolf Claw", flags: { [M]: { item: R({ kind: "item" }) } } });
    claw.actor = actor;
    const r = await svc.use(claw, { dnaGrants: [{ id: "e", dna: "Item.wolf", mode: "evolve", from: "Item.semi", lasts: "permanent" }] });
    expect(r.evolved).toEqual([{ from: "Semi-Werewolf", to: "Werewolf" }]);
    expect(actor.items.get(flag(actor).active.race).name).toBe("Werewolf");
    expect(actor.items.get(semi.id)).toBeUndefined();
    expect((await svc.use(claw, { dnaGrants: [{ id: "e", dna: "Item.wolf", mode: "evolve", from: "Item.semi", lasts: "permanent" }] })).evolved).toEqual([]);
  });
});

describe("Configure → DNA rows", () => {
  it("rows show the right choices; add, remove and evolve keep the rules valid", () => {
    let d = dnaGrantEdit({}, "dnaGrants.add", "1");
    expect(d.dnaGrants).toHaveLength(1);
    d = dnaGrantEdit(d, "dnaGrants.0.mode", "evolve");
    expect(d.dnaGrants[0]).toMatchObject({ mode: "evolve", lasts: "permanent", from: "" });
    const v = buildDnaGrantsView({ draft: d, dna: [{ uuid: "Item.w", name: "Werewolf", rarity: "epic", fields: ["race"] }], fields: [{ id: "race", label: "Race" }], L: (k) => k });
    expect(v.rows[0].evolve).toBe(true);
    expect(v.rows[0].lasts.map((o) => o.value)).toEqual(["permanent"]);
    expect(v.rows[0].activates).toBeNull();
    expect(dnaGrantEdit(d, "dnaGrants.remove", d.dnaGrants[0].id).dnaGrants).toEqual([]);
    expect(dnaGrantEdit(d, "name", "x")).toBeNull();
  });
});
