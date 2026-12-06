import { describe, it, expect, vi } from "vitest";
import { rollName } from "../src/core/items/roll-plan.mjs";
import { createWriteGateway } from "../src/services/write-gateway.mjs";
import { createItemUse } from "../src/services/item-use.mjs";
import { chargeState, exhaustOutcome, recharge } from "../src/core/items/uses.mjs";
import { defaultItemRules, validateItemRules } from "../src/core/items/rules.mjs";
import { makeDoc, silentLogger, ForcedDeletion } from "./stubs.mjs";

const M = "buxaframework";
const dice = { id: "d1", name: "Hit", label: "Damage", mode: "fixed", count: 2, faces: 6, modifier: { kind: "none" }, bonus: 1, rollMode: "normal" };
const rulesWith = (uses, extra = {}) => ({ ...defaultItemRules(), dice: [dice], uses, ...extra });
const usage = (used, rev = used) => ({ flags: { [M]: { usage: { schemaVersion: 1, used, rev } } } });

const setup = ({ source = {}, roll, postChat, uuid = "Actor.a.Item.i", createTransformed } = {}) => {
  const logger = silentLogger();
  const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger });
  const doc = makeDoc({ system: { quantity: 1 }, ...source }, { uuid });
  doc.isOwner = true;
  const deleteItem = vi.fn(async () => {});
  const uses = createItemUse({
    gateway,
    roll: roll ?? (async (formula) => ({ total: 8, formula })),
    postChat: postChat ?? (async () => {}),
    deleteItem,
    createTransformed: createTransformed ?? (async () => ({ uuid: "Actor.a.Item.new", name: "New" })),
    logger
  });
  return { doc, uses, deleteItem, logger, gateway };
};
const used = (doc) => doc._source.flags?.[M]?.usage?.used ?? 0;

describe("charges (pure)", () => {
  it("remaining never goes below zero; lowering max counts as exhausted", () => {
    expect(chargeState(rulesWith({ max: 2, onExhaust: "disable" }), { schemaVersion: 1, used: 5 })).toMatchObject({ remaining: 0, exhausted: true });
  });
  it("recharge fails when already full", () => {
    expect(recharge(rulesWith({ max: 2, onExhaust: "disable" }), undefined)).toEqual({ ok: false, reason: "full" });
  });
  it("destroy/transform are blocked while the item holds contents", () => {
    const r = rulesWith({ max: 1, onExhaust: "destroy" });
    expect(exhaustOutcome(r, { schemaVersion: 1, used: 1 }, { holdsContents: true })).toEqual({ action: "disable", blocked: "holds-contents" });
  });
  it("validates recharge options and the transform target", () => {
    const errors = validateItemRules(rulesWith({ max: 1, onExhaust: "transform", recharge: { turns: { every: 0, rule: "own" } } }));
    expect(errors).toContain("uses.transformTo: pick the item it turns into");
    expect(errors).toContain("uses.recharge.turns.every: 1 to 100 turns");
  });
});

describe("use pipeline", () => {
  it("one use spends exactly one charge, rolls, and posts", async () => {
    const postChat = vi.fn(async () => {});
    const { doc, uses } = setup({ postChat });
    const res = await uses.use(doc, rulesWith({ max: 3, onExhaust: "disable" }));
    expect(res).toMatchObject({ ok: true, result: { formula: "2d6+1" } });
    expect(used(doc)).toBe(1);
    expect(postChat).toHaveBeenCalledOnce();
  });

  it("a double click counts once", async () => {
    const { doc, uses } = setup();
    const rules = rulesWith({ max: 3, onExhaust: "disable" });
    const [a, b] = await Promise.all([uses.use(doc, rules), uses.use(doc, rules)]);
    expect([a.ok, b.ok].sort()).toEqual([false, true]);
    expect([a.reason, b.reason]).toContain("already-using");
    expect(used(doc)).toBe(1);
  });

  it("exhausted items refuse with a reason and write nothing", async () => {
    const { doc, uses } = setup({ source: usage(2) });
    const res = await uses.use(doc, rulesWith({ max: 2, onExhaust: "disable" }));
    expect(res).toEqual({ ok: false, reason: "exhausted" });
    expect(doc.writes).toHaveLength(0);
  });

  it("a failed roll gives the charge back", async () => {
    const { doc, uses } = setup({ roll: async () => { throw new Error("bad formula"); } });
    const res = await uses.use(doc, rulesWith({ max: 3, onExhaust: "disable" }));
    expect(res).toEqual({ ok: false, reason: "roll-failed" });
    expect(used(doc)).toBe(0);
  });

  it("a failed chat post only warns; the use still counts (R22)", async () => {
    const { doc, uses, logger } = setup({ postChat: async () => { throw new Error("chat down"); } });
    const res = await uses.use(doc, rulesWith({ max: 3, onExhaust: "disable" }));
    expect(res.ok).toBe(true);
    expect(used(doc)).toBe(1);
    expect(logger.calls.warn).toHaveLength(1);
  });

  it("advantage rolls the dice twice and keeps the higher", async () => {
    const { doc, uses } = setup();
    const res = await uses.use(doc, rulesWith(null, { dice: [{ ...dice, rollMode: "advantage" }] }));
    expect(res.result.formula).toBe("{2d6+1,2d6+1}kh");
  });

  it("a one-off change (NPC action right-click) rolls the first die with advantage or a bonus, this time only (board 110 A)", async () => {
    const { doc, uses } = setup();
    expect((await uses.use(doc, rulesWith(null), { once: { rollMode: "advantage" } })).result.formula).toBe("{2d6+1,2d6+1}kh");
    expect((await uses.use(doc, rulesWith(null), { once: { rollMode: "disadvantage", bonus: 2 } })).result.formula).toBe("{2d6+1,2d6+1}kl+2");
    expect((await uses.use(doc, rulesWith(null), { once: { bonus: -1 } })).result.formula).toBe("2d6+1-1");
    expect((await uses.use(doc, rulesWith(null))).result.formula).toBe("2d6+1");
  });

  it("destroy on empty: a stack loses one and resets charges; the last one is deleted", async () => {
    const stack = setup({ source: { system: { quantity: 3 }, ...usage(0) } });
    await stack.uses.use(stack.doc, rulesWith({ max: 1, onExhaust: "destroy" }));
    expect(stack.doc._source.system.quantity).toBe(2);
    expect(used(stack.doc)).toBe(0);

    const single = setup({ source: { system: { quantity: 1 } } });
    await single.uses.use(single.doc, rulesWith({ max: 1, onExhaust: "destroy" }));
    expect(single.deleteItem).toHaveBeenCalledOnce();
  });

  it("an item changed by someone else between read and write is re-read before spending", async () => {
    const { doc, uses } = setup({ source: usage(0, 0) });
    const rules = rulesWith({ max: 1, onExhaust: "disable" });
    // Another client spends the only charge first.
    doc._source.flags[M].usage = { schemaVersion: 1, used: 1, rev: 1 };
    const res = await uses.use(doc, rules);
    expect(res).toEqual({ ok: false, reason: "exhausted" });
  });

  it("recharge refills and refuses when full", async () => {
    const { doc, uses } = setup({ source: usage(2) });
    const rules = rulesWith({ max: 2, onExhaust: "disable" });
    expect(await uses.recharge(doc, rules)).toMatchObject({ ok: true, restored: 2 });
    expect(used(doc)).toBe(0);
    expect(await uses.recharge(doc, rules)).toEqual({ ok: false, reason: "full" });
  });

  it("transform on empty: creates the new item, then removes the old one", async () => {
    const created = { uuid: "Actor.a.Item.new" };
    const createTransformed = vi.fn(async () => created);
    const { doc, uses, deleteItem } = setup({ createTransformed });
    const res = await uses.use(doc, rulesWith({ max: 1, onExhaust: "transform", transformTo: "Item.target" }));
    expect(res.outcome).toMatchObject({ action: "transform", to: "Item.target" });
    expect(createTransformed).toHaveBeenCalledWith(doc, "Item.target");
    expect(deleteItem).toHaveBeenCalledWith(doc);
  });

  it("transform from a stack: one becomes the new item, the rest stay with fresh charges", async () => {
    const { doc, uses, deleteItem } = setup({ source: { system: { quantity: 3 } } });
    await uses.use(doc, rulesWith({ max: 1, onExhaust: "transform", transformTo: "Item.target" }));
    expect(doc._source.system.quantity).toBe(2);
    expect(used(doc)).toBe(0);
    expect(deleteItem).not.toHaveBeenCalled();
  });

  it("the charge reset after a stack loses one also resets the turn count (no early turn recharge)", async () => {
    for (const onExhaust of ["destroy", "transform"]) {
      const { doc, uses } = setup({ source: { system: { quantity: 3 }, flags: { [M]: { usage: { schemaVersion: 1, used: 0, rev: 0, turns: 2 } } } } });
      await uses.use(doc, rulesWith({ max: 1, onExhaust, transformTo: "Item.target" }));
      expect(doc._source.system.quantity).toBe(2);
      expect(doc._source.flags[M].usage).toMatchObject({ used: 0, turns: 0 });
    }
  });

  it("a missing target changes nothing and says so", async () => {
    const { doc, uses, deleteItem, logger } = setup({ createTransformed: async () => { throw new Error("not found"); } });
    const res = await uses.use(doc, rulesWith({ max: 1, onExhaust: "transform", transformTo: "Item.gone" }));
    expect(res.outcome).toEqual({ action: "disable", failed: "transform" });
    expect(deleteItem).not.toHaveBeenCalled();
    expect(logger.calls.userError).toHaveLength(1);
  });
});

describe("skills in the use pipeline (board 57 A)", () => {
  it("a passive or a branch is never used: nothing rolls or is spent", async () => {
    const roll = vi.fn(async () => ({ total: 1 }));
    const { doc, uses } = setup({ roll });
    for (const kind of ["passive", "branch"]) expect(await uses.use(doc, rulesWith({ max: 2, onExhaust: "disable" }, { kind }))).toEqual({ ok: false, reason: "not-usable" });
    expect(roll).not.toHaveBeenCalled();
    expect(used(doc)).toBe(0);
  });
});

describe("stacks in the use pipeline (board 68 C)", () => {
  const setupStacks = (stacksOnUser, extraRows = []) => {
    const logger = silentLogger();
    const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger });
    const doc = makeDoc({ system: { quantity: 1 } }, { uuid: "Actor.a.Item.i" });
    doc.isOwner = true;
    doc.actor = { uuid: "Actor.a", name: "Aria", isOwner: true };
    const effects = {
      list: () => [{ id: "e1", instance: { template: "Item.holy", stacks: stacksOnUser } }],
      takeStacks: vi.fn(async () => ({ ok: true, stacks: 0 })), apply: vi.fn(), prepareUse: async () => ({ ok: true, plan: null })
    };
    const postChat = vi.fn(async () => {});
    const uses = createItemUse({ gateway, roll: async (f) => ({ total: 8, formula: f }), postChat, deleteItem: vi.fn(), createTransformed: vi.fn(), effects, logger,
      stackDocs: { targets: () => [], fromUuid: async () => ({ name: "Holy Power" }), user: () => ({ id: "u", isGM: false }) } });
    const rules = rulesWith({ max: 3, onExhaust: "disable" }, { stacks: [{ id: "n", kind: "need", who: "user", uuid: "Item.holy", cmp: "min", n: 3, ifNot: "block" }, { id: "t", kind: "take", who: "user", uuid: "Item.holy", n: 3 }, ...extraRows] });
    return { doc, uses, effects, postChat, rules };
  };

  it("not enough stacks: refused before anything is spent", async () => {
    const { doc, uses, effects, rules } = setupStacks(2);
    expect(await uses.use(doc, rules)).toMatchObject({ ok: false, reason: "stack-needs" });
    expect(used(doc)).toBe(0);
    expect(effects.takeStacks).not.toHaveBeenCalled();
    expect(uses.stackCheck(doc, rules)).toMatchObject({ ok: false });
  });

  it("enough: the charge is spent, the stacks are used up, the card says so", async () => {
    const { doc, uses, effects, postChat, rules } = setupStacks(4);
    expect(await uses.use(doc, rules)).toMatchObject({ ok: true });
    expect(used(doc)).toBe(1);
    expect(effects.takeStacks).toHaveBeenCalledWith(doc.actor, "e1", 3, { force: true, reason: "used" });
    expect(postChat.mock.calls[0][1].effects).toEqual([expect.objectContaining({ ok: true, took: 3, name: "Holy Power" })]);
  });

  it("a use tells the user's stack rules 'used'", async () => {
    const { doc, uses, effects, rules } = setupStacks(4);
    effects.react = vi.fn(async () => []);
    await uses.use(doc, rules);
    expect(effects.react).toHaveBeenCalledWith(doc.actor, "used", { cats: [] });
  });
});

describe("several rolls with no choice saved (owner 2026-12-05: Fire Bolt rolled Bolt and Unleash every time)", () => {
  it("asks which roll, makes only that one, named as on the sheet", async () => {
    const bolt = { ...dice, id: "b", name: "", label: "Damage", count: 1, faces: 4, bonus: 0, style: { label: "Bolt" } };
    const unleash = { ...dice, id: "u", name: "", label: "Damage", count: 1, faces: 8, bonus: 0, style: { label: "Unleash" } };
    const rules = { ...defaultItemRules(), dice: [bolt, unleash] };
    const pickRoll = vi.fn(async () => 1);
    const formulas = [];
    const doc = makeDoc({ system: { quantity: 1 } }, { uuid: "Actor.a.Item.f" });
    doc.isOwner = true;
    const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger: silentLogger() });
    const uses = createItemUse({ gateway, roll: async (f) => { formulas.push(f); return { total: 5, formula: f }; }, postChat: async () => {}, deleteItem: vi.fn(), createTransformed: vi.fn(), logger: silentLogger(), pickRoll });
    expect((await uses.use(doc, rules)).ok).toBe(true);
    expect(pickRoll).toHaveBeenCalledOnce();
    expect(formulas).toHaveLength(1);
    expect(formulas[0]).toMatch(/^1d8/);
    expect(rollName(bolt)).toBe("Bolt");
    expect(rollName({ name: "", label: "Damage" })).toBe("Damage");
    expect(rollName({}, 2)).toBe("#3");
  });
});

describe("several rolls on one item (board 92)", () => {
  const two = (extra = {}) => ({ ...defaultItemRules(), dice: [dice, { ...dice, id: "d2", name: "Sweep", count: 1, faces: 4, bonus: 0, cost: { resource: "st", amount: 5 } }], ...extra });
  const withActor = (stamina, pickRoll = undefined) => {
    const formulas = [];
    const posted = [];
    const logger = silentLogger();
    const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger });
    const doc = makeDoc({ system: { quantity: 1 } }, { uuid: "Actor.a.Item.i" });
    doc.isOwner = true;
    doc.actor = { id: "a" };
    let left = stamina;
    const resources = { get: () => ({ value: left, label: "Stamina" }), change: async (_a, _r, d) => { left += d; return { ok: true }; } };
    const uses = createItemUse({ gateway, roll: async (f) => { formulas.push(f); return { total: 5, formula: f }; }, postChat: async (_i, card) => posted.push(card), deleteItem: vi.fn(), createTransformed: vi.fn(), resources, logger, pickRoll });
    return { doc, uses, formulas, posted, left: () => left };
  };
  it("each on its own: every roll, the costs paid", async () => {
    const t = withActor(10);
    const r = await t.uses.use(t.doc, two({ rollUse: "each" }));
    expect(r.ok).toBe(true);
    expect(t.formulas).toEqual(["2d6[Hit]+1", "1d4[Sweep]"]);
    expect(t.posted[0].more).toHaveLength(1);
    expect(t.left()).toBe(5);
  });
  it("all added: one roll; a chosen roll alone; not enough stops before anything", async () => {
    const t = withActor(10);
    await t.uses.use(t.doc, two({ rollUse: "sum" }));
    expect(t.formulas).toEqual(["(2d6[Hit]+1) + (1d4[Sweep])"]);
    const u = withActor(10);
    await u.uses.use(u.doc, two({ rollUse: "pick" }), { roll: 0 });
    expect(u.formulas).toEqual(["2d6+1"]);
    expect(u.left()).toBe(10);
    const v = withActor(2);
    expect((await v.uses.use(v.doc, two({ rollUse: "each" }))).reason).toBe("cannot-afford");
    expect(v.formulas).toEqual([]);
  });
});
