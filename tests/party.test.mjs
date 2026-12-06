import { describe, it, expect, vi } from "vitest";
import * as P from "../src/core/party/party.mjs";
import { createParty } from "../src/services/party.mjs";

describe("party (board 64)", () => {
  it("reads the flag safely and keeps the GM's storage size in range", () => {
    expect(P.readParty(null)).toBeNull();
    const p = P.readParty({ schemaVersion: 1, name: "Wolves", storage: { columns: 99, rows: 6 }, groups: [{ id: "g1", name: "Bosses", actors: ["Actor.a", "Actor.a", 5] }, { id: "bad id!" }],
      subtabs: [{ id: "s1", kind: "advanced", rows: [{ actor: "Actor.m", slots: ["Item.x"] }, { actor: "Actor.m" }] }], trees: [{ treeId: "t1", spend: "chosen", spenders: ["a1"] }, { treeId: "t1" }] });
    expect(p.storage).toEqual({ columns: 10, rows: 6 }); // out of range → the default width (board 81: 10)
    expect(p.groups).toEqual([{ id: "g1", name: "Bosses", color: "#7cc8ff", size: "md", hidden: false, actors: ["Actor.a"] }]);
    expect(p.subtabs[0].rows).toEqual([{ actor: "Actor.m", slots: ["Item.x"] }]);
    expect(p.trees).toHaveLength(1);
    expect(P.partyInventoryConfig({ mode: "simple", columns: 10, rows: 5, slots: 50 }, p)).toMatchObject({ columns: 10, rows: 6, slots: 60 });
    // Board 81: a new party starts with no storage at all; zero rows is allowed.
    expect(P.defaultParty().storage).toEqual({ columns: 10, rows: 0 });
    expect(P.readParty({ schemaVersion: 1, storage: { columns: 5, rows: 0 } }).storage).toEqual({ columns: 5, rows: 0 });
  });
  it("edits groups, subtabs, rows and tree rules", () => {
    let p = P.defaultParty();
    p = P.addGroup(p, { id: "g1", name: "Bosses", color: "#e07a7a" });
    p = P.addActor(p, "g1", "Actor.boss");
    p = P.addActor(p, "g1", "Actor.boss");
    expect(p.groups[0].actors).toEqual(["Actor.boss"]);
    p = P.addSubtab(p, { id: "s1", name: "Services", kind: "advanced" });
    p = P.addRow(p, "s1", "Actor.mira");
    p = P.addSlot(p, "s1", "Actor.mira", "Actor.mira.Item.heal");
    expect(p.subtabs[0].rows[0].slots).toEqual(["Actor.mira.Item.heal"]);
    p = P.addGroup(p, { id: "g2", name: "Town" }, "s1");
    p = P.moveGroup(P.addGroup(p, { id: "g3", name: "Allies" }), "g3", -1);
    expect(p.groups.map((g) => g.id)).toEqual(["g3", "g1"]);
    expect(p.subtabs[0].groups[0].name).toBe("Town");
    p = P.setTreeRules(p, "t1", { spend: "chosen", spenders: ["aria"], rewards: "learner" });
    expect(P.maySpend(p.trees[0], "aria")).toBe(true);
    expect(P.maySpend(p.trees[0], "borin")).toBe(false);
    expect(P.maySpend(p.trees[0], "borin", true)).toBe(true);
    expect(P.receiversOf(p.trees[0], ["aria", "borin"], "aria")).toEqual(["aria"]);
    expect(P.receiversOf({ ...p.trees[0], rewards: "party" }, ["aria", "borin"], "aria")).toEqual(["aria", "borin"]);
  });
  it("the GM makes one party actor, owned by every player; only the GM edits it", async () => {
    let made = null;
    const write = (a, k, produce) => { a._source.flags.buxaframework[k] = produce(a._source.flags.buxaframework[k]); return { ok: true }; };
    let gm = true;
    const svc = createParty({ gateway: { updateFlag: async (a, k, f) => write(a, k, f) }, isGM: () => gm, getConfig: () => ({ columns: 10, rows: 5, slots: 50 }),
      docs: { find: () => made, create: async (data) => { made = { ...data, _source: { flags: structuredClone(data.flags) } }; return made; } } });
    await Promise.all([svc.ensure(), svc.ensure()]);
    expect(made).toMatchObject({ type: "group", ownership: { default: 3 } });
    expect(svc.isParty(made)).toBe(true);
    await svc.edit((p) => ({ ...p, storage: { columns: 8, rows: 4 } }));
    expect(svc.inventoryConfig(made, { columns: 10, rows: 5 })).toMatchObject({ columns: 8, rows: 4, slots: 32 });
    expect(svc.inventoryConfig({ _source: { flags: {} } }, { columns: 10 })).toEqual({ columns: 10 });
    gm = false;
    expect((await svc.edit((p) => p)).reason).toBe("not-allowed");
  });
});

import { peopleView } from "../src/ui/party/people-context.mjs";
describe("party People tab view", () => {
  const L = (k) => k;
  const p = P.readParty({ ...P.defaultParty(), groups: [{ id: "g1", name: "Bosses", actors: ["Actor.b", "Actor.gone"] }, { id: "g2", name: "Secret", hidden: true, actors: [] }],
    subtabs: [{ id: "s1", name: "Services", kind: "advanced", rows: [{ actor: "Actor.m", slots: ["Item.h", "Item.gone"] }] }, { id: "s2", name: "Plot", hidden: true }] });
  const actorOf = (u) => ({ "Actor.b": { uuid: u, name: "Boss" }, "Actor.m": { uuid: u, name: "Mira" } })[u] ?? null;
  const itemOf = (u) => (u === "Item.h" ? { uuid: u, name: "Heal" } : null);
  const players = [{ uuid: "Actor.a", name: "Aria" }];
  it("players see Players and visible groups only; missing actors are skipped", () => {
    const v = peopleView({ p, isGM: false, players, actorOf, itemOf, picker: { open: true, query: "", actors: [] }, L });
    expect(v.groups.map((g) => g.id)).toEqual(["players", "g1"]);
    expect(v.groups[1].faces.map((f) => f.name)).toEqual(["Boss"]);
    expect(v.subs.map((s) => s.id)).toEqual(["", "s1"]);
    expect(v.picker).toBeNull();
    expect(v.canAddGroup).toBe(false);
  });
  it("the GM sees hidden groups and subtabs, the picker, and an advanced subtab's rows", () => {
    const v = peopleView({ p, isGM: true, players, actorOf, itemOf, picker: { open: true, query: "", actors: [{ uuid: "Actor.x" }] }, L });
    expect(v.groups.map((g) => g.id)).toEqual(["players", "g1", "g2"]);
    expect(v.subs.map((s) => s.id)).toEqual(["", "s1", "s2"]);
    expect(v.picker.actors).toHaveLength(1);
    const adv = peopleView({ p, sub: "s1", isGM: false, players, actorOf, itemOf, L });
    expect(adv.kind).toBe("advanced");
    expect(adv.rows).toEqual([{ uuid: "Actor.m", name: "Mira", slots: [{ uuid: "Item.h", name: "Heal" }] }]);
    expect(peopleView({ p, sub: "s2", isGM: false, players, actorOf, itemOf, L }).sub).toBeNull();
  });
});

import { readBoard } from "../src/core/inventory/board.mjs";
import { emptyEquipmentLayout, normalizeEquipmentLayout, SLOT_TYPES } from "../src/core/equipment/layout.mjs";
import { buildDesignerView } from "../src/ui/apps/equipment-designer-context.mjs";

const W = { enabled: false, capacity: 100 };
describe("board 81: the party starts with nothing", () => {
  it("a grid with no cells is empty, and equipped cells add rows of its width", () => {
    const empty = readBoard({ mode: "complex", columns: 10, rows: 0, slots: 0, weight: W }, [], {});
    expect(empty.rows).toBe(0);
    const carriage = readBoard({ mode: "complex", columns: 5, rows: 0, slots: 0, weight: W }, [], {}, { bonus: 20 });
    expect([carriage.cols, carriage.rows, carriage.blocked.size]).toEqual([5, 4, 0]);
    const simple = readBoard({ mode: "simple", columns: 10, rows: 0, slots: 0, weight: W }, [], {});
    expect([simple.slots, simple.rows]).toEqual([0, 0]);
  });
  it("the party layout starts with no slots and is a valid layout; party slot types exist", () => {
    expect(emptyEquipmentLayout().slots).toEqual([]);
    expect(normalizeEquipmentLayout(emptyEquipmentLayout()).errors).toEqual([]);
    for (const t of ["vehicle", "mount", "base", "cargo"]) expect(SLOT_TYPES[t]).toBeTruthy();
  });
  it("the designer shows which layout is edited, party types first and gold", () => {
    const L = (k) => k;
    const v = buildDesignerView({ which: "party", draft: emptyEquipmentLayout(), tab: "main", selected: null, copying: null, errors: [], dirty: false }, { localize: L, format: L });
    expect(v.layouts.find((x) => x.on).id).toBe("party");
    expect(v.palette.slice(0, 4).every((p) => p.gold)).toBe(true);
    const c = buildDesignerView({ which: "character", draft: emptyEquipmentLayout(), tab: "main", selected: null, copying: null, errors: [], dirty: false }, { localize: L, format: L });
    expect(c.palette.some((p) => p.gold)).toBe(false);
  });
});

describe("party people tab: search timer", () => {
  it("closing the sheet cancels a pending search redraw", async () => {
    vi.useFakeTimers();
    try {
      const { createPartyPeople } = await import("../src/ui/party/party-people.mjs");
      const env = { game: { i18n: { localize: (k) => k, format: (k) => k }, user: { isGM: true } }, foundry: { utils: {} } };
      const people = createPartyPeople({ env, party: {} });
      const handlers = {};
      const sheetEvents = {};
      const sheet = {
        people: { query: "" },
        render: vi.fn(async () => {}),
        addEventListener: (type, fn) => { sheetEvents[type] = fn; },
        element: { addEventListener: (type, fn) => { handlers[type] = fn; }, querySelector: () => null }
      };
      people.wire(sheet);
      handlers.input({ target: { matches: () => true, value: "orc" } });
      sheetEvents.close();
      await vi.advanceTimersByTimeAsync(500);
      expect(sheet.people.query).toBe("orc");
      expect(sheet.render).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
