// Several items arriving at once (Items sidebar → the party) must each get a place: no write overwrites another.
import { describe, it, expect } from "vitest";
import { createWriteGateway } from "../src/services/write-gateway.mjs";
import { createInventory } from "../src/services/inventory.mjs";
import { defaultInventoryConfig, readPlacements } from "../src/core/inventory/board.mjs";
import { makeDoc, silentLogger, ForcedDeletion } from "./stubs.mjs";

const M = "buxaframework";

function setup({ shared = false } = {}) {
  const logger = silentLogger();
  const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger });
  const actor = makeDoc({ flags: {} }, { uuid: "Actor.party" });
  const map = new Map();
  let seq = 0;
  actor.items = { get: (id) => map.get(id), [Symbol.iterator]: () => map.values() };
  const docs = {
    create: async (_a, list) => {
      await new Promise((r) => setTimeout(r, 1));
      return list.map((d) => {
        const id = `i${++seq}`;
        const doc = makeDoc({ system: { quantity: 1 }, flags: {} }, { uuid: `Actor.party.Item.${id}` });
        Object.assign(doc, { id, name: d.name, img: "" });
        map.set(id, doc);
        return doc;
      });
    },
    remove: async (_a, ids) => ids.forEach((id) => map.delete(id))
  };
  const ops = new Map();
  const requests = [];
  // The active GM is this client: a request runs the registered handler, like the authority gateway does for a GM.
  const authority = { register: (op, fn) => ops.set(op, fn), request: async (op, payload) => { requests.push(op); return { ok: true, result: await ops.get(op)({ payload, senderId: "u1" }) }; } };
  const cfg = { ...defaultInventoryConfig(), mode: "simple", columns: 4, rows: 3, slots: 8 };
  const inv = createInventory({
    gateway, getConfig: () => cfg, docs, logger,
    ...(shared ? { authority, isShared: () => true, resolveActor: () => actor, userOf: () => ({ id: "u1" }) } : {})
  });
  actor.testUserPermission = () => true;
  actor.documentName = "Actor";
  inv.register();
  return { actor, inv, map, requests };
}

const placedIds = (actor) => {
  const p = readPlacements(actor._source.flags?.[M]?.inventory);
  return new Set([...Object.keys(p.cells ?? {}), ...Object.keys(p.slots ?? {})]);
};

describe("receive: several arrivals at once", () => {
  it("every item gets a place on one client", async () => {
    const { actor, inv, map } = setup();
    const res = await Promise.all(["A", "B", "C", "D"].map((name) => inv.receive(actor, { name, system: { quantity: 1 } })));
    expect(res.every((r) => r.ok)).toBe(true);
    const placed = placedIds(actor);
    for (const id of map.keys()) expect(placed.has(id)).toBe(true);
  });

  it("on a shared actor (the party) the placement runs on the active GM", async () => {
    const { actor, inv, map, requests } = setup({ shared: true });
    await Promise.all(["A", "B", "C"].map((name) => inv.receive(actor, { name, system: { quantity: 1 } })));
    expect(requests.filter((op) => op === "inventory.receivePlace")).toHaveLength(3);
    const placed = placedIds(actor);
    for (const id of map.keys()) expect(placed.has(id)).toBe(true);
  });
});
