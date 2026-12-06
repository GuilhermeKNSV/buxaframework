import { describe, it, expect, vi } from "vitest";
import { gmItemPoint } from "../src/services/tree-item-point.mjs";

// A player could repeat the "tree-point" socket request for endless points: the GM now uses the item up itself.
const fakeActor = (qty = 1) => {
  const items = new Map();
  const actor = { items: { get: (id) => items.get(id) }, createEmbeddedDocuments: vi.fn(async (_t, [data]) => { items.set(data._id, mkItem(data.system.quantity)); }) };
  const mkItem = (q) => {
    const item = {
      id: "i1", uuid: "Actor.a.Item.i1", _source: { system: { quantity: q }, flags: { buxaframework: { origin: "Compendium.x.Item.pt" } } },
      toObject: () => ({ _id: "i1", system: { quantity: item._source.system.quantity } }),
      update: vi.fn(async (d) => { item._source.system.quantity = d["system.quantity"]; return item; }),
      delete: vi.fn(async () => { items.delete("i1"); })
    };
    return item;
  };
  items.set("i1", mkItem(qty));
  return actor;
};
const fakeTrees = (result = { ok: true }) => ({
  treesForItem: (_a, uuid, src) => (src === "Compendium.x.Item.pt" ? [{ id: "T" }] : []),
  itemPoint: vi.fn(async () => result)
});
const payload = { treeId: "T", itemId: "i1", itemUuid: "Compendium.x.Item.pt" };

describe("GM tree-point: the GM uses the item up", () => {
  it("uses up the last item and gives one point; a repeated request gives nothing", async () => {
    const actor = fakeActor(1);
    const trees = fakeTrees();
    expect((await gmItemPoint(trees, actor, payload)).ok).toBe(true);
    expect(actor.items.get("i1")).toBeUndefined();
    expect(await gmItemPoint(trees, actor, payload)).toEqual({ ok: false, reason: "missing" });
    expect(trees.itemPoint).toHaveBeenCalledTimes(1);
  });
  it("decrements a stack", async () => {
    const actor = fakeActor(3);
    await gmItemPoint(fakeTrees(), actor, payload);
    expect(actor.items.get("i1")._source.system.quantity).toBe(2);
  });
  it("refuses an item the tree does not take or a uuid that is not the item's", async () => {
    const actor = fakeActor(2);
    const trees = fakeTrees();
    expect((await gmItemPoint(trees, actor, { ...payload, treeId: "other" })).reason).toBe("not-accepted");
    expect((await gmItemPoint(trees, actor, { ...payload, itemUuid: "Compendium.x.Item.else" })).reason).toBe("not-accepted");
    expect(trees.itemPoint).not.toHaveBeenCalled();
    expect(actor.items.get("i1")._source.system.quantity).toBe(2);
  });
  it("gives the item back when the point fails", async () => {
    const actor = fakeActor(1);
    const r = await gmItemPoint(fakeTrees({ ok: false, reason: "not-assigned" }), actor, payload);
    expect(r.ok).toBe(false);
    expect(actor.createEmbeddedDocuments).toHaveBeenCalled();
    expect(actor.items.get("i1")).toBeDefined();
  });
});
