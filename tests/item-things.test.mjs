import { describe, it, expect } from "vitest";
import { wantedThings, thingsDiff, thingErrors } from "../src/core/items/things.mjs";
import { validateItemRules, defaultItemRules } from "../src/core/items/rules.mjs";
import { createItemThings } from "../src/services/item-things.mjs";
import { buildThingsView } from "../src/ui/apps/item-things-config.mjs";
import { grantRows } from "../src/ui/sheets/item-sheet-extras.mjs";

const M = "buxaframework";
const thing = (id, kind, activation = "equipped") => ({ id, kind, uuid: `Item.${id}`, activation });

describe("things an item gives (core)", () => {
  it("validates the list; a missing list is fine", () => {
    expect(thingErrors(undefined, ["equipped", "passive"])).toEqual([]);
    expect(thingErrors([{ id: "a", kind: "spell", uuid: "", activation: "x" }], ["equipped", "passive"]).length).toBe(2);
    expect(validateItemRules({ ...defaultItemRules(), things: [thing("a", "item")] })).toEqual([]);
    expect(validateItemRules({ ...defaultItemRules(), things: [{ id: "a" }] }).length).toBeGreaterThan(0);
  });

  it("wants worn things, carried passives, never from given items or empty stacks", () => {
    const items = [
      { id: "ring", equipped: true, quantity: 1, things: [thing("t1", "item"), thing("t2", "skill", "passive")] },
      { id: "cloak", equipped: false, quantity: 1, things: [thing("t3", "effect"), thing("t4", "item", "passive")] },
      { id: "gift", given: true, equipped: true, quantity: 1, things: [thing("t5", "item")] },
      { id: "none", equipped: true, quantity: 0, things: [thing("t6", "item")] }
    ];
    expect(wantedThings(items).map((w) => w.key)).toEqual(["ring:t1", "ring:t2", "cloak:t4"]);
  });

  it("diffs: adds what is missing, removes what is no longer wanted, keeps a skill's moves", () => {
    const wanted = [{ key: "ring:t1" }, { key: "ring:t2" }];
    const have = [{ key: "ring:t2", docId: "s", type: "Item" }, { key: "ring:t2", docId: "m", type: "Item", move: true }, { key: "old:t9", docId: "x", type: "ActiveEffect" }];
    const d = thingsDiff(wanted, have);
    expect(d.add.map((w) => w.key)).toEqual(["ring:t1"]);
    expect(d.remove.map((h) => h.docId)).toEqual(["x"]);
  });

  it("a gift given twice (two clients at once) keeps one copy; the other goes", () => {
    const d = thingsDiff([{ key: "ring:t1" }], [{ key: "ring:t1", docId: "a", type: "Item" }, { key: "ring:t1", docId: "b", type: "Item" }]);
    expect(d.add).toEqual([]);
    expect(d.remove.map((h) => h.docId)).toEqual(["b"]);
  });
});

describe("things an item gives (service)", () => {
  const actorWith = (items, effects = []) => ({ uuid: "Actor.a", _source: { flags: {} }, items, effects });
  const item = (id, { equipped = true, things = null, granted = null } = {}) => ({
    id, _source: { system: { equipped, quantity: 1 }, flags: { [M]: { ...(things ? { item: { things } } : {}), ...(granted ? { granted } : {}) } } }
  });

  function setup(actor, dropAction = "create") {
    const log = [];
    const svc = createItemThings({
      moduleId: M, readRules: (f) => f?.item ?? null, logger: { error: () => {} },
      skills: { teach: async (_a, uuid, { extra }) => { log.push(["teach", uuid, extra.granted]); return { ok: true }; } },
      effects: { dropCondition: async (_a, uuid) => { log.push(["effect", uuid]); return { ok: true, id: "fx1", action: dropAction }; } },
      docs: {
        resolve: async (uuid) => ({ parent: null, toObject: () => ({ _id: "src", name: uuid, system: { equipped: true }, flags: {} }) }),
        create: async (_a, data) => { log.push(["create", data[0]]); return [{ id: "new" }]; },
        removeItems: async (_a, ids) => log.push(["removeItems", ids]),
        removeEffects: async (_a, ids) => log.push(["removeEffects", ids]),
        markEffect: async (_a, id, flags) => log.push(["mark", id, flags.granted])
      }
    });
    return { svc, log, actor };
  }

  it("gives an item (unworn, marked), a skill and an effect", async () => {
    const { svc, log, actor } = setup(actorWith([item("ring", { things: [thing("t1", "item"), thing("t2", "skill"), thing("t3", "effect")] })]));
    const r = await svc.sync(actor);
    expect(r).toMatchObject({ ok: true, added: 3, removed: 0 });
    const made = log.find((x) => x[0] === "create")[1];
    expect(made._id).toBeUndefined();
    expect(made.system.equipped).toBe(false);
    expect(made.flags[M]).toMatchObject({ granted: { schemaVersion: 1, item: "ring", thing: "t1" }, origin: "Item.t1" });
    expect(log.find((x) => x[0] === "teach")[2]).toEqual({ schemaVersion: 1, item: "ring", thing: "t2" });
    expect(log.find((x) => x[0] === "mark")).toEqual(["mark", "fx1", { schemaVersion: 1, item: "ring", thing: "t3" }]);
  });

  it("takes back what an unequipped or removed item gave", async () => {
    const given = { schemaVersion: 1, item: "ring", thing: "t1" };
    const actor = actorWith([item("ring", { equipped: false, things: [thing("t1", "item")] }), item("gift", { granted: given })],
      [{ id: "fx", _source: { flags: { [M]: { granted: { schemaVersion: 1, item: "gone", thing: "t9" } } } } }]);
    const { svc, log } = setup(actor);
    expect(svc.involved(actor)).toBe(true);
    const r = await svc.sync(actor);
    expect(r).toMatchObject({ added: 0, removed: 2 });
    expect(log).toEqual([["removeItems", ["gift"]], ["removeEffects", ["fx"]]]);
  });

  it("runs one sync at a time per actor (a burst does not give twice)", async () => {
    const actor = actorWith([item("ring", { things: [thing("t1", "item")] })]);
    const { svc, log } = setup(actor);
    const made = [];
    svc.sync(actor);
    const p = svc.sync(actor);
    // While the first sync runs, the made item appears on the actor (as Foundry would): the second pass finds it.
    actor.items.push(item("new", { granted: { schemaVersion: 1, item: "ring", thing: "t1" } }));
    await p;
    for (const x of log) if (x[0] === "create") made.push(x);
    expect(made.length).toBe(1);
  });

  it("a form gives while it is on, slotted or not, and nothing while off (board 95)", async () => {
    const form = (id) => ({ id, _source: { system: { quantity: 1 }, flags: { [M]: { item: { kind: "form", things: [thing("t1", "item")] } } } } });
    const on = { ...actorWith([form("wolf")]), _source: { flags: { [M]: { forms: { schemaVersion: 1, active: [{ id: "wolf", left: null, lent: [] }], base: null } } } } };
    expect((await setup(on).svc.sync(on)).added).toBe(1);
    const off = { ...actorWith([form("wolf")]), _source: { flags: { [M]: { skills: { schemaVersion: 1, slots: ["wolf"] } } } } };
    expect((await setup(off).svc.sync(off)).added).toBe(0);
  });

  it("an effect the character already had is not taken over (no mark), and a second giver does not stack it", async () => {
    const fx = (id, granted) => ({ id, _source: { flags: { [M]: { effect: { template: "Item.t3" }, ...(granted ? { granted } : {}) } } } });
    // Two items give the same effect; the ring's copy is on the character, so the cloak gives nothing (no restack).
    const both = actorWith([item("ring", { things: [thing("t3", "effect")] }), item("cloak", { things: [thing("t3", "effect")] })],
      [fx("fx1", { schemaVersion: 1, item: "ring", thing: "t3" })]);
    const a = setup(both);
    expect(await a.svc.sync(both)).toMatchObject({ added: 1, missing: 0 });
    expect(a.log).toEqual([]);
    // dropCondition stacked onto an effect it found (not made now): true, but no mark.
    const b = setup(actorWith([item("cloak", { things: [thing("t3", "effect")] })]), "update");
    expect(await b.svc.sync(b.actor)).toMatchObject({ added: 1, missing: 0 });
    expect(b.log).toEqual([["effect", "Item.t3"]]);
    // The cloak (which owns nothing) comes off: the ring's effect stays.
    const off = actorWith([item("ring", { things: [thing("t3", "effect")] }), item("cloak", { equipped: false, things: [thing("t3", "effect")] })],
      [fx("fx1", { schemaVersion: 1, item: "ring", thing: "t3" })]);
    const c = setup(off);
    await c.svc.sync(off);
    expect(c.log.some((x) => x[0] === "removeEffects")).toBe(false);
    // The ring (single giver, owns its effect) comes off: its effect goes.
    const solo = actorWith([item("ring", { equipped: false, things: [thing("t3", "effect")] })], [fx("fx1", { schemaVersion: 1, item: "ring", thing: "t3" })]);
    const d = setup(solo);
    await d.svc.sync(solo);
    expect(d.log).toEqual([["removeEffects", ["fx1"]]]);
  });

  it("an actor with nothing to do with gifts is left alone", () => {
    const { svc } = setup(actorWith([item("sword")]));
    expect(svc.involved(actorWith([item("sword")]))).toBe(false);
  });
});

describe("things in the configuration and on the card", () => {
  const L = (k) => k.split(".").pop();
  it("rows show the dropped thing, or the hint, or that it is gone", () => {
    const draft = { things: [thing("a", "item"), { ...thing("b", "skill"), uuid: "" }, thing("c", "effect")] };
    const info = (u) => (u === "Item.a" ? { name: "Torch", img: "t.webp", rarity: "rare" } : null);
    const rows = buildThingsView({ draft, info, localize: L });
    expect(rows[0]).toMatchObject({ name: "Torch", empty: false, gone: false });
    expect(rows[1]).toMatchObject({ empty: true, hint: "skill" });
    expect(rows[2]).toMatchObject({ gone: true });
    expect(rows[0].activation.find((a) => a.on).value).toBe("equipped");
  });

  it("the card lists what is given, by name", () => {
    const rows = grantRows({ things: [thing("a", "skill", "passive"), thing("b", "item")] }, { localize: L, format: L, thingName: (u) => (u === "Item.a" ? "Spin" : null) });
    expect(rows).toEqual([expect.objectContaining({ value: "Spin", text: "skill", note: "WhileCarried" })]);
  });
});
