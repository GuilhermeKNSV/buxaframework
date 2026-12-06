import { describe, it, expect, vi } from "vitest";
import { createWriteGateway } from "../src/services/write-gateway.mjs";
import { createItemUse } from "../src/services/item-use.mjs";
import { defaultItemRules } from "../src/core/items/rules.mjs";
import { makeDoc, silentLogger, ForcedDeletion } from "./stubs.mjs";

const M = "buxaframework";
const dice = { id: "d1", name: "Hit", label: "Damage", mode: "fixed", count: 1, faces: 6, modifier: { kind: "none" }, bonus: 0, rollMode: "normal" };

function setup({ change, effects = null, postChat = async () => {} }) {
  const logger = silentLogger();
  const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger });
  const doc = makeDoc({ system: { quantity: 1 } }, { uuid: "Actor.a.Item.i" });
  doc.isOwner = true;
  doc.actor = { id: "a" };
  const pool = { st: 10, mp: 10 };
  const resources = { get: (_a, id) => ({ value: pool[id], max: 10 }), change: (a, id, d) => change(pool, id, d) };
  const uses = createItemUse({ gateway, roll: async (f) => ({ total: 3, formula: f }), postChat, deleteItem: vi.fn(), createTransformed: vi.fn(), resources, effects, logger });
  return { doc, uses, pool };
}
const used = (doc) => doc._source.flags?.[M]?.usage?.used ?? 0;
const rules = () => ({ ...defaultItemRules(), dice: [{ ...dice, cost: { resource: "mp", amount: 4 } }], useCost: { resource: "st", amount: 3 }, uses: { max: 3, onExhaust: "disable" } });

describe("item use refunds when a later step throws (rule 7)", () => {
  it("a throw while paying gives back what was paid and the charge", async () => {
    const t = setup({ change: async (pool, id, d) => { if (id === "mp") throw new Error("boom"); pool[id] += d; return { ok: true }; } });
    const res = await t.uses.use(t.doc, rules());
    expect(res).toMatchObject({ ok: false, reason: "cannot-afford" });
    expect(t.pool).toEqual({ st: 10, mp: 10 });
    expect(used(t.doc)).toBe(0);
  });
  it("a throw in the effects gives everything back", async () => {
    const effects = { prepareUse: async () => ({ ok: true, plan: { x: 1 } }), runUse: async () => { throw new Error("fx"); } };
    const t = setup({ change: async (pool, id, d) => { pool[id] += d; return { ok: true }; }, effects });
    const res = await t.uses.use(t.doc, rules());
    expect(res).toMatchObject({ ok: false, reason: "effect-failed", effects: [] });
    expect(t.pool).toEqual({ st: 10, mp: 10 });
    expect(used(t.doc)).toBe(0);
  });
  it("a When-used change that throws is recorded as failed and the card still posts", async () => {
    const postChat = vi.fn(async () => {});
    const t = setup({ change: async (pool, id, d) => { if (id === "hp") throw new Error("boom"); pool[id] = (pool[id] ?? 0) + d; return { ok: true }; }, postChat });
    const res = await t.uses.use(t.doc, { ...rules(), onUse: [{ id: "a", resource: "hp", amount: "2" }, { id: "b", resource: "st", amount: "1" }] });
    expect(res.ok).toBe(true);
    expect(res.changes.map((c) => [c.resource, c.ok])).toEqual([["hp", false], ["st", true]]);
    expect(postChat).toHaveBeenCalledTimes(1);
    expect(used(t.doc)).toBe(1);
  });
  it("a recharge whose restore throws gives the payment back", async () => {
    const pool = { mp: 10 };
    const resources = { get: (_a, id) => ({ value: pool[id], max: 10 }), change: async (_a, id, d) => { pool[id] += d; return { ok: true }; } };
    const gateway = { updateFlag: async () => { throw new Error("boom"); } };
    const uses = createItemUse({ gateway, roll: async () => ({ total: 1 }), postChat: async () => {}, deleteItem: vi.fn(), createTransformed: vi.fn(), resources, logger: silentLogger() });
    const doc = { uuid: "Actor.a.Item.i", name: "Wand", actor: { id: "a" }, _source: { flags: { [M]: { usage: { schemaVersion: 1, used: 2, rev: 1 } } } } };
    const r = { ...defaultItemRules(), uses: { max: 3, onExhaust: "disable", recharge: { button: true, cost: { kind: "flat", amount: 4, resource: "mp" } } } };
    const res = await uses.recharge(doc, r);
    expect(res.ok).toBe(false);
    expect(pool.mp).toBe(10);
  });
});
