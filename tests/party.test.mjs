import { describe, it, expect } from "vitest";
import * as P from "../src/core/party/party.mjs";
import { createParty } from "../src/services/party.mjs";

describe("party (board 64)", () => {
  it("reads the flag safely and keeps the GM's storage size in range", () => {
    expect(P.readParty(null)).toBeNull();
    const p = P.readParty({ schemaVersion: 1, name: "Wolves", storage: { columns: 99, rows: 6 }, groups: [{ id: "g1", name: "Bosses", actors: ["Actor.a", "Actor.a", 5] }, { id: "bad id!" }],
      subtabs: [{ id: "s1", kind: "advanced", rows: [{ actor: "Actor.m", slots: ["Item.x"] }, { actor: "Actor.m" }] }], trees: [{ treeId: "t1", spend: "chosen", spenders: ["a1"] }, { treeId: "t1" }] });
    expect(p.storage).toEqual({ columns: 12, rows: 6 });
    expect(p.groups).toEqual([{ id: "g1", name: "Bosses", color: "#7cc8ff", size: "md", hidden: false, actors: ["Actor.a"] }]);
    expect(p.subtabs[0].rows).toEqual([{ actor: "Actor.m", slots: ["Item.x"] }]);
    expect(p.trees).toHaveLength(1);
    expect(P.partyInventoryConfig({ mode: "simple", columns: 10, rows: 5, slots: 50 }, p)).toMatchObject({ columns: 12, rows: 6, slots: 72 });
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
