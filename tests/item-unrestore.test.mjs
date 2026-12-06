import { describe, it, expect, vi } from "vitest";
import { createWriteGateway } from "../src/services/write-gateway.mjs";
import { createItemUse } from "../src/services/item-use.mjs";
import { unrestoreBy } from "../src/core/items/uses.mjs";
import { defaultItemRules } from "../src/core/items/rules.mjs";
import { makeDoc, silentLogger, ForcedDeletion } from "./stubs.mjs";

const M = "buxaframework";
const rules = () => ({ ...defaultItemRules(), uses: { max: 5, onExhaust: "disable" } });

describe("undoing a restore takes back only its own delta", () => {
  it("unrestoreBy adds the restored amount to the current value, capped at the max", () => {
    expect(unrestoreBy(rules(), { schemaVersion: 1, used: 1 }, 2).used).toBe(3);
    expect(unrestoreBy(rules(), { schemaVersion: 1, used: 4 }, 3).used).toBe(5);
    expect(unrestoreBy(rules(), { schemaVersion: 1, used: 2 }, 0).used).toBe(2);
  });

  it("a use made between the restore and its undo is kept", async () => {
    const logger = silentLogger();
    const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger });
    const doc = makeDoc({ flags: { [M]: { usage: { schemaVersion: 1, used: 4, rev: 1 } } } }, { uuid: "Actor.a.Item.i" });
    doc.isOwner = true;
    const uses = createItemUse({ gateway, roll: async () => ({ total: 1 }), postChat: async () => {}, deleteItem: vi.fn(), createTransformed: vi.fn(), logger });
    const r = rules();
    const res = await uses.restore(doc, r, 3, "test");
    expect(res).toMatchObject({ ok: true, restored: 3 });
    expect(doc._source.flags[M].usage.used).toBe(1);
    // Someone spends a charge meanwhile.
    await gateway.updateFlag(doc, "usage", (cur) => ({ ...cur, used: cur.used + 1 }));
    expect(doc._source.flags[M].usage.used).toBe(2);
    const undo = await uses.unrestore(doc, r, res.restored);
    expect(undo.ok).toBe(true);
    // The old snapshot (4) would have erased the newer spend; the delta gives 2 + 3 = 5.
    expect(doc._source.flags[M].usage.used).toBe(5);
  });
});
