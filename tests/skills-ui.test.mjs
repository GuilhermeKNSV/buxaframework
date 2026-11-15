import { describe, it, expect } from "vitest";
import { createSkills } from "../src/services/skills.mjs";
import { buildSkillsPanelView } from "../src/ui/skills/skills-panel-context.mjs";
import { buildSkillConfigView } from "../src/ui/apps/skill-config.mjs";
import { skillBlocks } from "../src/ui/sheets/skill-card.mjs";
import { loadoutView } from "../src/core/skills/skills.mjs";

const L = (k) => k;
const F = (k, d) => `${k}:${JSON.stringify(d)}`;

describe("skills panel view (board 57 A)", () => {
  const skills = [{ id: "fm", kind: "branch" }, { id: "b1", kind: "magic", branchOf: "fm" }, { id: "sb", kind: "magic" }, { id: "ff", kind: "passive" }, { id: "es", kind: "magic" }];
  const info = (id) => ({ name: id, img: `${id}.png`, rarity: "rare", uuid: `Actor.a.Item.${id}` });
  const make = (cap, open = []) => ({ ...loadoutView(skills, { equipped: ["fm", "sb"], passive: ["ff"], open }, cap), skills });

  it("capped sections show their free slots and count; unlimited ones one empty slot", () => {
    const v = buildSkillsPanelView({ view: make({ skill: 4, passive: null }), info, open: true, localize: L });
    expect(v.equipped.map((s) => s.id)).toEqual(["fm", "sb"]);
    expect(v.equippedCap).toBe("2 / 4");
    expect(v.equippedFree.map((f) => f.at)).toEqual([2, 3]);
    expect(v.passiveCap).toBe("1 / ∞");
    expect(v.passiveFree).toHaveLength(1);
    expect(v.unequipped.map((s) => s.id)).toEqual(["es"]);
  });

  it("an equipped branch carries its moves and its open state", () => {
    const closed = buildSkillsPanelView({ view: make({ skill: null, passive: null }), info, open: false, localize: L });
    expect(closed.equipped[0]).toMatchObject({ branch: true, count: 1, open: false });
    expect(closed.equipped[0].moves.map((m) => m.id)).toEqual(["b1"]);
    const open = buildSkillsPanelView({ view: make({ skill: null, passive: null }, ["fm"]), info, open: false, localize: L });
    expect(open.equipped[0].open).toBe(true);
  });
});

describe("Configure → Skills and the item card", () => {
  const info = (u) => ({ "Item.fm": { name: "Flame", img: "f.png", kind: "branch", rarity: "epic", moves: ["Item.fb"] }, "Item.fb": { name: "Ball", img: "b.png", kind: "magic", rarity: "rare" } })[u] ?? null;

  it("items teach and give slots; branches list moves; skills and effects get no section", () => {
    const item = buildSkillConfigView({ draft: { kind: "item", learn: { uuid: "Item.fm", consume: false }, skillSlots: { skill: 2 } }, info, localize: L, format: F });
    expect(item.learn).toMatchObject({ name: "Flame", consume: false, bad: false });
    expect(item.slots).toEqual({ skill: 2, passive: 0 });
    const branch = buildSkillConfigView({ draft: { kind: "branch", moves: ["Item.fb", "Item.gone"] }, info, localize: L, format: F });
    expect(branch.moves.map((m) => [m.name, m.bad, m.first, m.last])).toEqual([["Ball", false, true, false], ["BUXA.SkillCfg.Unknown", true, false, true]]);
    expect(buildSkillConfigView({ draft: { kind: "magic" }, info, localize: L, format: F })).toBeNull();
    expect(buildSkillConfigView({ draft: { kind: "effect" }, info, localize: L, format: F })).toBeNull();
  });

  it("the card shows what an item teaches, with a branch's moves", () => {
    const b = skillBlocks({ kind: "item", learn: { uuid: "Item.fm", consume: true }, skillSlots: { skill: 1, passive: 0 } }, info, { localize: L, format: F });
    expect(b.teaches.name).toBe("Flame");
    expect(b.teaches.moves.map((m) => m.name)).toEqual(["Ball"]);
    expect(b.teaches.usedUp).toBe("BUXA.SkillCard.UsedUp");
    expect(skillBlocks({ kind: "item" }, info, { localize: L, format: F }).teaches).toBeNull();
  });
});

describe("skills service: a skill dropped on a sheet", () => {
  it("is taught with its moves, once; a non-skill is refused", async () => {
    const mk = (id, rules) => ({ id, uuid: `Item.${id}`, name: id, _source: { flags: { buxaframework: { item: rules } }, system: {} }, toObject() { return { name: id, flags: { buxaframework: { item: rules } } }; } });
    const world = { "Item.fm": mk("fm", { kind: "branch", moves: ["Item.fb"] }), "Item.fb": mk("fb", { kind: "magic" }), "Item.sw": mk("sw", { kind: "item" }) };
    const actor = { isOwner: true, items: [], _source: { flags: {} } };
    let n = 0;
    const svc = createSkills({ gateway: {}, rulesOf: (i) => i._source.flags.buxaframework.item, resolve: async (u) => world[u] ?? null,
      docs: { create: async (_a, data) => data.map((d) => { const it = { id: `n${++n}`, name: d.name, _source: { flags: d.flags, system: {} } }; actor.items.push(it); return it; }), remove: async () => {} } });
    expect(await svc.teach(actor, "Item.fm")).toMatchObject({ ok: true, skill: "fm", moves: 1, ids: ["n1", "n2"] });
    expect(actor.items).toHaveLength(2);
    expect((await svc.teach(actor, "Item.fm")).reason).toBe("known");
    expect((await svc.teach(actor, "Item.sw")).reason).toBe("no-skill");
  });
});

import { grantRows } from "../src/ui/sheets/item-sheet-extras.mjs";
describe("item card: what an item gives", () => {
  it("one styled row each: compartments, cells, hidden slots, skill and passive slots", () => {
    const rows = grantRows({ storage: { compartments: [{ label: "Vials", cols: 3, rows: 2, mask: [1, 2, 3, 4, 5, 6] }] }, grants: { cells: 7, unlocks: ["a"] }, skillSlots: { skill: 2, passive: 0 } }, { localize: L, format: F });
    expect(rows.map((r) => [r.value, r.text])).toEqual([["6", "Vials"], ["+7", "BUXA.Grant.Cells"], ["+1", "BUXA.Grant.Unlock"], ["+2", "BUXA.SkillCfg.SkillSlots"]]);
    expect(rows.every((r) => r.icon.startsWith("<svg"))).toBe(true);
    expect(grantRows({}, { localize: L, format: F })).toEqual([]);
  });
});

describe("skills: a copy from another character keeps its source", () => {
  it("is not learned twice", async () => {
    const mk = (id, rules, skill) => ({ id, uuid: `Item.${id}`, name: id, _source: { flags: { buxaframework: { item: rules, ...(skill ? { skill } : {}) } }, system: {} }, toObject() { return { name: id, flags: { buxaframework: { item: rules } } }; } });
    const world = { "Item.fb": mk("fb", { kind: "magic" }), "Actor.b.Item.x": mk("x", { kind: "magic" }, { schemaVersion: 1, source: "Item.fb" }) };
    const actor = { isOwner: true, items: [], _source: { flags: {} } };
    let n = 0;
    const svc = createSkills({ gateway: {}, rulesOf: (i) => i._source.flags.buxaframework.item, resolve: async (u) => world[u] ?? null,
      docs: { create: async (_a, data) => data.map((d) => { const it = { id: `n${++n}`, name: d.name, _source: { flags: d.flags, system: {} } }; actor.items.push(it); return it; }), remove: async () => {} } });
    expect((await svc.teach(actor, "Item.fb")).ok).toBe(true);
    expect((await svc.teach(actor, "Actor.b.Item.x")).reason).toBe("known");
  });
});

import { stripForKind } from "../src/core/skills/skills.mjs";
import { newItemData } from "../src/core/creation/new-document.mjs";
describe("kind switches leave nothing that still acts", () => {
  it("skills drop teach/slots/storage; only branches keep moves", () => {
    const all = { learn: { uuid: "Item.x", consume: true }, skillSlots: { skill: 1 }, storage: { compartments: [] }, grants: { cells: 2 }, moves: ["Item.m"] };
    expect(Object.keys(stripForKind({ ...all, kind: "magic" }))).toEqual(["kind"]);
    expect(Object.keys(stripForKind({ ...all, kind: "branch" })).sort()).toEqual(["kind", "moves"]);
    expect(Object.keys(stripForKind({ ...all, kind: "item" })).sort()).toEqual(["grants", "kind", "learn", "skillSlots", "storage"]);
  });
});
describe("new skills", () => {
  it("are dnd5e features, not weapons", () => {
    expect(newItemData({ name: "Flame", kind: "weapon", skill: "branch" }).data).toMatchObject({ type: "feat" });
    expect(newItemData({ name: "Sword", kind: "weapon" }).data.type).not.toBe("feat");
  });
});

import { equipSlotsText } from "../src/ui/sheets/item-sheet-extras.mjs";
describe("item card: slot, lock and key", () => {
  it("shows where it is worn (not for skills) and who/what opens a bag", () => {
    expect(equipSlotsText({ kind: "item", equip: { enabled: true, any: false, types: ["ring", "neck"] } }, null, L)).toBe("BUXA.EqD.Type.ring, BUXA.EqD.Type.neck");
    expect(equipSlotsText({ kind: "item", equip: { enabled: false } }, null, L)).toBe("");
    expect(equipSlotsText({ kind: "magic", equip: { enabled: true, any: true } }, null, L)).toBe("");
    const rows = grantRows({ storage: { compartments: [{ label: "Chest", cols: 2, rows: 2, mask: [1, 2, 3, 4] }], opening: { who: "gm", key: { uuid: "Item.k", name: "Rusty Key", match: "item" }, then: "break", once: true } } }, { localize: L, format: F });
    expect(rows.map((r) => r.value)).toEqual(["4", "BUXA.Grant.Who.gm", "Rusty Key"]);
    expect(rows[2].note).toBe("BUXA.Grant.Then.break · BUXA.Grant.Once");
  });
});

import { effectRows } from "../src/ui/sheets/item-sheet-extras.mjs";
describe("item card: hidden slot names, skill effect wording", () => {
  it("names the hidden slots an item unlocks", () => {
    const rows = grantRows({ grants: { cells: 0, unlocks: ["r3"] } }, { localize: L, format: F, slotName: (id) => (id === "r3" ? "Third Ring" : null) });
    expect(rows[0]).toMatchObject({ value: "+1", text: "Third Ring", note: "BUXA.Grant.UnlockedWhile" });
  });
  it("a skill's while-equipped effect lands on yourself, not 'the wearer'", () => {
    const info = () => ({ name: "Aura", img: "a.png", rarity: "rare", effect: { discovery: "revealed", mode: "passive", triggers: [], modifiers: [] } });
    const opts = { isGM: true, localize: L, format: F, resource: (x) => x, attribute: (x) => x, field: (x) => x };
    expect(effectRows([{ uuid: "Item.a", when: "equipped", target: "self" }], info, { ...opts, skill: true })[0].who).toBe("BUXA.Att.Who.self");
    expect(effectRows([{ uuid: "Item.a", when: "equipped", target: "self" }], info, opts)[0].who).toBe("BUXA.Att.Who.wearer");
  });
});
