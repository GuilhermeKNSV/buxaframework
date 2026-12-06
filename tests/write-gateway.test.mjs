import { describe, it, expect } from "vitest";
import { createWriteGateway } from "../src/services/write-gateway.mjs";
import { makeDoc, silentLogger, ForcedDeletion } from "./stubs.mjs";

const M = "buxaframework";
const setup = (source, opts) => {
  const logger = silentLogger();
  const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger });
  return { gateway, logger, doc: makeDoc(source, opts) };
};
const flag = (doc, key) => doc._source.flags?.[M]?.[key];

describe("write gateway", () => {
  it("creates a flag with rev 1", async () => {
    const { gateway, doc } = setup();
    const res = await gateway.updateFlag(doc, "inventory", () => ({ schemaVersion: 1, items: ["a"] }));
    expect(res).toMatchObject({ ok: true, changed: true });
    expect(flag(doc, "inventory")).toEqual({ schemaVersion: 1, items: ["a"], rev: 1 });
  });

  it("reports changed:false when a preUpdate hook cancels the update", async () => {
    const { gateway, doc } = setup({ flags: { [M]: { inv: { schemaVersion: 1, a: 1, rev: 1 } } }, system: { q: 1 } }, { cancel: true });
    const res = await gateway.updateFlag(doc, "inv", (cur) => ({ ...cur, a: 2 }));
    expect(res).toMatchObject({ ok: true, changed: false, cancelled: true, value: { schemaVersion: 1, a: 1, rev: 1 } });
    expect(await gateway.update(doc, { system: { q: 2 } })).toMatchObject({ ok: true, changed: false, cancelled: true });
  });

  it("skips no-op writes entirely", async () => {
    const { gateway, doc } = setup({ flags: { [M]: { inventory: { schemaVersion: 1, items: ["a"], rev: 3 } } } });
    const res = await gateway.updateFlag(doc, "inventory", (cur) => ({ ...cur }));
    expect(res).toMatchObject({ ok: true, changed: false });
    expect(doc.writes).toHaveLength(0);
  });

  it("sends only the changed keys, deletions as the _del operator", async () => {
    const { gateway, doc } = setup({ flags: { [M]: { inv: { schemaVersion: 1, a: 1, b: 2, rev: 1 } } } });
    await gateway.updateFlag(doc, "inv", ({ b: _b, ...rest }) => ({ ...rest, a: 5 }));
    const sent = doc.writes[0].flags[M].inv;
    expect(sent.a).toBe(5);
    expect(sent.b).toBeInstanceOf(ForcedDeletion);
    expect(sent.rev).toBe(2);
    expect(sent).not.toHaveProperty("schemaVersion");
    expect(flag(doc, "inv")).toEqual({ schemaVersion: 1, a: 5, rev: 2 });
  });

  it("serializes rapid writes so none is lost (each reads fresh data)", async () => {
    const { gateway, doc } = setup({ flags: { [M]: { counter: { schemaVersion: 1, n: 0, rev: 0 } } } });
    await Promise.all(Array.from({ length: 20 }, () => gateway.updateFlag(doc, "counter", (c) => ({ ...c, n: c.n + 1 }))));
    expect(flag(doc, "counter")).toMatchObject({ n: 20, rev: 20 });
  });

  it("refuses a stale plan (expected rev no longer current)", async () => {
    const { gateway, doc } = setup({ flags: { [M]: { inv: { schemaVersion: 1, x: 1, rev: 4 } } } });
    const res = await gateway.updateFlag(doc, "inv", (c) => ({ ...c, x: 2 }), { expectedRev: 3 });
    expect(res).toMatchObject({ ok: false, reason: "stale" });
    expect(doc.writes).toHaveLength(0);
  });

  it("never lets the producer mutate stored data", async () => {
    const { gateway, doc } = setup({ flags: { [M]: { inv: { schemaVersion: 1, list: [1], rev: 1 } } } });
    const res = await gateway.updateFlag(doc, "inv", (c) => { c.list.push(2); return c; });
    expect(res).toMatchObject({ ok: false, reason: "error" });
    expect(flag(doc, "inv").list).toEqual([1]);
  });

  it("reports a failed write once and keeps the old value", async () => {
    const { gateway, doc, logger } = setup({ flags: { [M]: { inv: { schemaVersion: 1, x: 1, rev: 1 } } } }, { fail: true });
    const res = await gateway.updateFlag(doc, "inv", (c) => ({ ...c, x: 2 }));
    expect(res).toMatchObject({ ok: false, reason: "error" });
    expect(res.value).toMatchObject({ x: 1 });
    expect(logger.calls.userError).toHaveLength(1);
  });

  it("deletes a flag when the producer returns undefined", async () => {
    const { gateway, doc } = setup({ flags: { [M]: { inv: { schemaVersion: 1, rev: 1 } } } });
    await gateway.updateFlag(doc, "inv", () => undefined);
    expect(flag(doc, "inv")).toBeUndefined();
  });

  it("update() sends only fields that differ from the source", async () => {
    const { gateway, doc } = setup({ system: { quantity: 2, equipped: false } });
    expect(await gateway.update(doc, { system: { quantity: 2 } })).toMatchObject({ changed: false });
    await gateway.update(doc, { system: { quantity: 3, equipped: false } });
    expect(doc.writes).toEqual([{ system: { quantity: 3 } }]);
  });

  it("drains its per-document queues", async () => {
    const { gateway, doc } = setup();
    await gateway.updateFlag(doc, "a", () => ({ schemaVersion: 1 }));
    await new Promise((r) => setTimeout(r, 0));
    expect(gateway.pending()).toBe(0);
  });
});

describe("write gateway: Foundry operators in update()", () => {
  it("passes an operator instance as it is (a type change needs system as a ForcedReplacement)", async () => {
    class Replace { constructor(v) { this.v = v; } }
    const { gateway, doc } = setup({ type: "weapon", system: { damage: 4 } });
    const op = new Replace({});
    await gateway.update(doc, { type: "loot", system: op });
    expect(doc.writes[0].system).toBe(op);
    expect(doc.writes[0].type).toBe("loot");
  });
});
