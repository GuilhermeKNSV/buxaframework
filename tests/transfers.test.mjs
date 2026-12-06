import { describe, it, expect, vi } from "vitest";
import { createTransfers } from "../src/services/transfers.mjs";

function setup({ receiveOk = true, takeOk = true, worldOk = true } = {}) {
  const giver = { name: "Aria", testUserPermission: () => true, items: new Map(), deleteEmbeddedDocuments: vi.fn(async () => {}) };
  const taker = { name: "Bran", documentName: "Actor", deleteEmbeddedDocuments: vi.fn(async () => {}) };
  const item = { id: "i1", name: "Gem", parent: giver, _source: { system: { quantity: 3 } }, toObject: () => ({ _id: "i1", name: "Gem", system: { quantity: 3, equipped: true } }) };
  giver.items.set("i1", item);
  const order = [];
  const restore = vi.fn(async () => { order.push("restore"); });
  const inventory = {
    receive: vi.fn(async () => { order.push("receive"); return receiveOk ? { ok: true, id: "new" } : { ok: false, reason: "create-failed" }; }),
    // takeOut hands back the data that left (a bag's contents packed inside it).
    takeOut: vi.fn(async (_a, _id, q) => { order.push("take"); return takeOk ? { ok: true, data: { name: "Gem", system: { quantity: q, equipped: false }, flags: { buxaframework: { bagContents: [{ id: "x" }] } } }, restore } : { ok: false, reason: "missing" }; })
  };
  const F = {
    doc: async (uuid) => (uuid === "item" ? item : uuid === "taker" ? taker : null),
    user: () => ({ id: "u" }),
    createWorldItem: vi.fn(async (data) => { order.push("world"); if (!worldOk) throw new Error("no"); return { id: "w", data }; }),
    deleteWorldItem: vi.fn(async () => {}),
    canCreateItems: () => true
  };
  const t = createTransfers({ authority: { register() {}, request() {} }, inventory, foundry: F, logger: { error() {}, warn() {} } });
  return { t, giver, taker, inventory, F, order, restore };
}

describe("transfers (R51, R52, scene R14)", () => {
  it("give: out of the giver (with a bag's contents), then into the receiver", async () => {
    const { t, order, inventory } = setup();
    const r = await t.handlers.handleGive({ payload: { itemUuid: "item", targetUuid: "taker", quantity: 2 }, senderId: "u" });
    expect(r).toEqual({ name: "Gem", quantity: 2, to: "Bran" });
    expect(order).toEqual(["take", "receive"]);
    expect(inventory.receive.mock.calls[0][1].system.quantity).toBe(2);
    expect(inventory.receive.mock.calls[0][1].flags.buxaframework.bagContents).toHaveLength(1);
  });
  it("give: if the receiver can't take it, the giver gets it back", async () => {
    const { t, restore } = setup({ receiveOk: false });
    await expect(t.handlers.handleGive({ payload: { itemUuid: "item", targetUuid: "taker" }, senderId: "u" })).rejects.toThrow("create-failed");
    expect(restore).toHaveBeenCalled();
  });
  it("to the sidebar: out of the actor, then the world item; a failure gives it back", async () => {
    const ok = setup();
    expect(await ok.t.toWorld({ actor: ok.giver, itemId: "i1", user: {} })).toMatchObject({ ok: true, quantity: 3 });
    expect(ok.order).toEqual(["take", "world"]);
    expect(ok.F.createWorldItem.mock.calls[0][0].system.equipped).toBe(false);
    expect(ok.F.createWorldItem.mock.calls[0][0].flags.buxaframework.bagContents).toHaveLength(1);
    const bad = setup({ worldOk: false });
    expect((await bad.t.toWorld({ actor: bad.giver, itemId: "i1", user: {} })).ok).toBe(false);
    expect(bad.restore).toHaveBeenCalled();
  });
  it("to the sidebar: a world item creation that a hook cancels (no document back) gives the item back", async () => {
    const s = setup();
    s.F.createWorldItem.mockImplementation(async () => undefined);
    expect(await s.t.toWorld({ actor: s.giver, itemId: "i1", user: {} })).toEqual({ ok: false, reason: "write-failed" });
    expect(s.restore).toHaveBeenCalled();
  });
  it("to the sidebar from a shared (party) actor: refused for players (GM queue only), allowed for the GM", async () => {
    const s = setup();
    s.inventory.isShared = () => true;
    expect(await s.t.toWorld({ actor: s.giver, itemId: "i1", user: {} })).toEqual({ ok: false, reason: "not-allowed" });
    expect(s.order).toEqual([]);
    expect(await s.t.toWorld({ actor: s.giver, itemId: "i1", user: { isGM: true } })).toMatchObject({ ok: true, quantity: 3 });
  });
});
