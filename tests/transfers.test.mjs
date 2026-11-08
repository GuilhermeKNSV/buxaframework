import { describe, it, expect, vi } from "vitest";
import { createTransfers } from "../src/services/transfers.mjs";

function setup({ receiveOk = true, takeOk = true } = {}) {
  const giver = { name: "Aria", testUserPermission: () => true, items: new Map(), deleteEmbeddedDocuments: vi.fn(async () => {}) };
  const taker = { name: "Bran", deleteEmbeddedDocuments: vi.fn(async () => {}) };
  const item = { id: "i1", name: "Gem", parent: giver, _source: { system: { quantity: 3 } }, toObject: () => ({ _id: "i1", name: "Gem", system: { quantity: 3, equipped: true } }) };
  giver.items.set("i1", item);
  const order = [];
  const inventory = {
    receive: vi.fn(async () => { order.push("receive"); return receiveOk ? { ok: true, id: "new" } : { ok: false, reason: "create-failed" }; }),
    takeOut: vi.fn(async () => { order.push("take"); return takeOk ? { ok: true } : { ok: false, reason: "missing" }; })
  };
  const F = {
    doc: async (uuid) => (uuid === "item" ? item : uuid === "taker" ? taker : null),
    user: () => ({ id: "u" }),
    createWorldItem: vi.fn(async (data) => { order.push("world"); return { id: "w", data }; }),
    deleteWorldItem: vi.fn(async () => {}),
    canCreateItems: () => true
  };
  const t = createTransfers({ authority: { register() {}, request() {} }, inventory, foundry: F, logger: { error() {}, warn() {} } });
  return { t, giver, taker, inventory, F, order };
}

describe("transfers (R51, R52, scene R14)", () => {
  it("give: receiver first, then the giver loses it", async () => {
    const { t, order, inventory } = setup();
    const r = await t.handlers.handleGive({ payload: { itemUuid: "item", targetUuid: "taker", quantity: 2 }, senderId: "u" });
    expect(r).toEqual({ name: "Gem", quantity: 2, to: "Bran" });
    expect(order).toEqual(["receive", "take"]);
    expect(inventory.receive.mock.calls[0][1].system.quantity).toBe(2);
  });
  it("give: if the giver cannot lose it, the receiver's copy is removed again", async () => {
    const { t, taker } = setup({ takeOk: false });
    await expect(t.handlers.handleGive({ payload: { itemUuid: "item", targetUuid: "taker" }, senderId: "u" })).rejects.toThrow("missing");
    expect(taker.deleteEmbeddedDocuments).toHaveBeenCalledWith("Item", ["new"]);
  });
  it("to the sidebar: world item first, then the actor copy; failure deletes the world item", async () => {
    const ok = setup();
    expect(await ok.t.toWorld({ actor: ok.giver, itemId: "i1", user: {} })).toMatchObject({ ok: true, quantity: 3 });
    expect(ok.order).toEqual(["world", "take"]);
    expect(ok.F.createWorldItem.mock.calls[0][0].system.equipped).toBe(false);
    const bad = setup({ takeOk: false });
    expect((await bad.t.toWorld({ actor: bad.giver, itemId: "i1", user: {} })).ok).toBe(false);
    expect(bad.F.deleteWorldItem).toHaveBeenCalled();
  });
});
