import { describe, it, expect, vi } from "vitest";
import { createWriteGateway } from "../src/services/write-gateway.mjs";
import { createItemUse } from "../src/services/item-use.mjs";
import { defaultItemRules } from "../src/core/items/rules.mjs";
import { makeDoc, silentLogger, ForcedDeletion } from "./stubs.mjs";

// Foundry resolves update() with undefined when a preUpdate hook cancels it: the gateway says { ok: true, cancelled: true }.
const M = "buxaframework";
const rules = () => ({ ...defaultItemRules(), uses: { max: 5, onExhaust: "disable" } });

function setup() {
  const logger = silentLogger();
  const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger });
  const doc = makeDoc({ flags: { [M]: { usage: { schemaVersion: 1, used: 4, rev: 1 } } } }, { uuid: "Actor.a.Item.i" });
  doc.isOwner = true;
  const roll = vi.fn(async () => ({ total: 1 }));
  const uses = createItemUse({ gateway, roll, postChat: async () => {}, deleteItem: vi.fn(), createTransformed: vi.fn(), logger });
  doc.update = async () => undefined;
  return { doc, uses, roll };
}

describe("a write cancelled by a preUpdate hook is not a success", () => {
  it("restoring charges reports a failure", async () => {
    const { doc, uses } = setup();
    expect(await uses.restore(doc, rules(), 3, "test")).toEqual({ ok: false, reason: "write-failed" });
    expect(doc._source.flags[M].usage.used).toBe(4);
  });
  it("a use whose charge was not spent does not go ahead for free", async () => {
    const { doc, uses } = setup();
    const res = await uses.use(doc, rules());
    expect(res.ok).toBe(false);
    expect(doc._source.flags[M].usage.used).toBe(4);
  });
});
