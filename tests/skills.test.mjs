import { describe, it, expect } from "vitest";
import { validateSkillRules, readLoadout, loadoutView, moveSkill, toggleBranch, slotBonus, capacity, learnBlock, readSkillFlag, skillUsable } from "../src/core/skills/skills.mjs";
import { validateItemRules, defaultItemRules } from "../src/core/items/rules.mjs";

const errs = (rules) => { const out = []; validateSkillRules(rules, (f, m) => out.push(`${f}: ${m}`)); return out; };

describe("skills (board 57 A)", () => {
  it("rules: learn, moves and slots are checked; the new kinds are valid", () => {
    expect(errs({ learn: { uuid: "Item.abc", consume: true }, moves: ["Item.a", "Item.b"], skillSlots: { skill: 1, passive: 2 } })).toEqual([]);
    expect(errs({ learn: { uuid: "", consume: true } })).toEqual(["learn.uuid: drop a skill"]);
    expect(errs({ moves: ["Item.a", "Item.a"] })).toEqual(["moves: a move is listed twice"]);
    expect(errs({ skillSlots: { skill: 99 } })).toHaveLength(1);
    for (const kind of ["magic", "passive", "branch"]) expect(validateItemRules({ ...defaultItemRules(), kind })).toEqual([]);
  });

  const skills = [
    { id: "fm", kind: "branch" }, { id: "fb", kind: "magic", branchOf: "fm" }, { id: "fc", kind: "magic", branchOf: "fm" },
    { id: "sun", kind: "magic" }, { id: "wind", kind: "passive" }, { id: "orphan", kind: "magic", branchOf: "gone" }
  ];
  it("the panel: moves sit inside their branch; the rest is equipped, passive or not equipped", () => {
    const v = loadoutView(skills, readLoadout({ schemaVersion: 1, equipped: ["fm", "wind", "nope"], passive: ["wind"], open: ["fm"] }), { skill: null, passive: null });
    expect(v.equipped).toEqual(["fm"]);
    expect(v.passive).toEqual(["wind"]);
    expect(v.unequipped).toEqual(["sun", "orphan"]);
    expect(v.moves).toEqual({ fm: ["fb", "fc"] });
    expect([...v.open]).toEqual(["fm"]);
  });
  it("equipping respects kinds and slot limits; unlimited by default", () => {
    const v = loadoutView(skills, readLoadout(null), { skill: 1, passive: null });
    const a = moveSkill(v, { id: "sun", kind: "magic" }, "equipped");
    expect(a.ok).toBe(true);
    const v2 = loadoutView(skills, a.loadout, { skill: 1, passive: null });
    expect(moveSkill(v2, { id: "fm", kind: "branch" }, "equipped")).toEqual({ ok: false, reason: "full" });
    expect(moveSkill(v2, { id: "wind", kind: "passive" }, "equipped")).toEqual({ ok: false, reason: "wrong-kind" });
    expect(moveSkill(v2, { id: "sun", kind: "magic" }, "none").loadout.equipped).toEqual([]);
    expect(moveSkill(v2, { id: "wind", kind: "passive" }, "passive").ok).toBe(true);
    expect(toggleBranch(v2, "fm").open).toEqual(["fm"]);
  });
  it("slots from carried items; learning the same skill twice is refused", () => {
    expect(slotBonus([{ rules: { skillSlots: { skill: 1 } } }, { rules: { skillSlots: { skill: 2, passive: 1 } } }, { rules: {} }])).toEqual({ skill: 3, passive: 1 });
    expect(capacity(null, 5)).toBeNull();
    expect(capacity(4, 2)).toBe(6);
    expect(learnBlock("Item.x", ["Item.x"])).toBe("known");
    expect(learnBlock("Item.y", ["Item.x"])).toBeNull();
    expect(readSkillFlag({ schemaVersion: 1, source: "Item.x", branchOf: "fm" })).toEqual({ source: "Item.x", branchOf: "fm" });
  });
});

import { createSkills } from "../src/services/skills.mjs";

describe("skills service: learning", () => {
  const mk = (id, rules, extra = {}) => ({ id, uuid: `Item.${id}`, name: id, _source: { flags: { buxaframework: { item: rules, ...(extra.flags ?? {}) } }, system: { quantity: extra.qty ?? 1 } }, toObject() { return { name: id, flags: { buxaframework: { item: rules } } }; } });
  const world = { "Item.fm": mk("fm", { kind: "branch", moves: ["Item.fb", "Item.fc"] }), "Item.fb": mk("fb", { kind: "magic" }), "Item.fc": mk("fc", { kind: "magic" }) };
  const setup = (bookQty = 1, failMoves = false) => {
    const actor = { isOwner: true, items: [], _source: { flags: {} } };
    const book = mk("book", { kind: "item", learn: { uuid: "Item.fm", consume: true } }, { qty: bookQty });
    actor.items.push(book);
    let n = 0;
    const docs = {
      create: async (_a, data) => {
        if (failMoves && data.some((d) => d.flags.buxaframework.skill.branchOf)) throw new Error("nope");
        const made = data.map((d) => { const it = { id: `n${++n}`, name: d.name, _source: { flags: d.flags, system: {} } }; actor.items.push(it); return it; });
        return made;
      },
      remove: async (_a, ids) => { actor.items = actor.items.filter((i) => !ids.includes(i.id)); }
    };
    const updates = [];
    const svc = createSkills({ gateway: { update: async (doc, ch) => { updates.push(ch); return { ok: true }; }, updateFlag: async () => ({ ok: true }) },
      rulesOf: (i) => i._source.flags.buxaframework.item, resolve: async (u) => world[u] ?? null, docs });
    return { actor, book, svc, updates };
  };
  it("a branch comes with its moves, inside it; the book is used up; learning again is refused", async () => {
    const { actor, book, svc } = setup();
    expect(await svc.learn(actor, book)).toEqual({ ok: true, skill: "fm", moves: 2, consumed: true });
    const v = svc.view(actor);
    expect(v.unequipped.map((id) => actor.items.find((i) => i.id === id).name)).toEqual(["fm"]);
    expect(Object.values(v.moves)[0]).toHaveLength(2);
    expect(actor.items.some((i) => i.id === "book")).toBe(false);
    const again = mk("book2", { kind: "item", learn: { uuid: "Item.fm", consume: true } });
    actor.items.push(again);
    expect((await svc.learn(actor, again)).reason).toBe("known");
  });
  it("several books: one is spent; moves that fail undo the branch", async () => {
    const a = setup(3);
    await a.svc.learn(a.actor, a.book);
    expect(a.updates).toEqual([{ "system.quantity": 2 }]);
    const b = setup(1, true);
    expect((await b.svc.learn(b.actor, b.book)).reason).toBe("failed");
    expect(b.actor.items.map((i) => i.id)).toEqual(["book"]);
  });

  it("an empty stack (quantity 0) of a used-up book teaches nothing and is left alone", async () => {
    const { actor, book, svc } = setup(0);
    expect((await svc.learn(actor, book)).ok).toBe(false);
    expect(actor.items.map((i) => i.id)).toEqual(["book"]);
  });

  it("two books of the same skill used at once teach it once (the second says known)", async () => {
    const { actor, book, svc } = setup();
    const second = mk("book2", { kind: "item", learn: { uuid: "Item.fm", consume: true } });
    actor.items.push(second);
    const [r1, r2] = await Promise.all([svc.learn(actor, book), svc.learn(actor, second)]);
    expect([r1.ok, r2.ok]).toEqual([true, false]);
    expect(r2.reason).toBe("known");
    expect(actor.items.filter((i) => i.name === "fm")).toHaveLength(1);
    expect(actor.items.some((i) => i.id === "book2")).toBe(true);
  });

  it("if the book can't be used up, the skill is taken back (the same book can't teach everyone)", async () => {
    const a = setup(3);
    a.svc = createSkills({ gateway: { update: async () => ({ ok: false, reason: "error" }), updateFlag: async () => ({ ok: true }) },
      rulesOf: (i) => i._source.flags.buxaframework.item, resolve: async (u) => world[u] ?? null,
      docs: { create: async (_x, data) => data.map((d, k) => { const it = { id: `m${k}`, name: d.name, _source: { flags: d.flags, system: {} } }; a.actor.items.push(it); return it; }), remove: async (_x, ids) => { a.actor.items = a.actor.items.filter((i) => !ids.includes(i.id)); } } });
    expect((await a.svc.learn(a.actor, a.book)).reason).toBe("failed");
    expect(a.actor.items.map((i) => i.id)).toEqual(["book"]);
  });
});

describe("skill use (hotbar shortcut of a skill that was unequipped later)", () => {
  const lo = readLoadout({ schemaVersion: 1, equipped: ["fire", "br"], passive: ["tough"], open: [] });
  it("only an equipped skill, or a move of an equipped branch, can be used", () => {
    expect(skillUsable({ id: "fire", kind: "magic", branchOf: null }, lo)).toBe(true);
    expect(skillUsable({ id: "ice", kind: "magic", branchOf: null }, lo)).toBe(false);
    expect(skillUsable({ id: "m1", kind: "magic", branchOf: "br" }, lo)).toBe(true);
    expect(skillUsable({ id: "m2", kind: "magic", branchOf: "other" }, lo)).toBe(false);
    expect(skillUsable({ id: "tough", kind: "passive", branchOf: null }, lo)).toBe(false);
    expect(skillUsable({ id: "br", kind: "branch", branchOf: null }, lo)).toBe(false);
    expect(skillUsable({ id: "sword", kind: "weapon", branchOf: null }, lo)).toBe(true);
  });
});

describe("skills service: loadout writes read the saved loadout, not a stale copy", () => {
  // A gateway like the real one: writes on one document run one at a time, the producer gets the saved value.
  const gatewayFor = () => {
    let tail = Promise.resolve();
    return {
      update: async () => ({ ok: true }),
      updateFlag(doc, key, produce) {
        const run = tail.then(async () => {
          await new Promise((r) => setTimeout(r, 1));
          const cur = doc._source.flags.buxaframework?.[key];
          const next = produce(cur === undefined ? undefined : structuredClone(cur));
          doc._source.flags.buxaframework = { ...(doc._source.flags.buxaframework ?? {}), [key]: next };
          return { ok: true };
        });
        tail = run.catch(() => {});
        return run;
      }
    };
  };
  const setup = (cap = null) => {
    const sk = (id) => ({ id, _source: { flags: { buxaframework: { item: { kind: "magic" } } } } });
    const actor = { isOwner: true, items: [sk("a"), sk("b")], _source: { flags: {} } };
    const svc = createSkills({ gateway: gatewayFor(), rulesOf: (i) => i._source.flags.buxaframework.item, limits: () => ({ skill: cap, passive: null }), resolve: async () => null, docs: {} });
    return { actor, svc };
  };
  it("two quick equips both stay equipped", async () => {
    const { actor, svc } = setup();
    await Promise.all([svc.move(actor, "a", "equipped"), svc.move(actor, "b", "equipped")]);
    expect(svc.view(actor).equipped).toEqual(["a", "b"]);
  });
  it("two quick equips into one free slot: the second is refused as full", async () => {
    const { actor, svc } = setup(1);
    const [r1, r2] = await Promise.all([svc.move(actor, "a", "equipped"), svc.move(actor, "b", "equipped")]);
    expect(r1.ok).toBe(true);
    expect(r2).toEqual({ ok: false, reason: "full" });
    expect(svc.view(actor).equipped).toEqual(["a"]);
  });
});
