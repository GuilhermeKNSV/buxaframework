import { describe, it, expect, vi } from "vitest";
vi.mock("../src/ui/base/notices.mjs", () => ({ notices: { info: () => {}, warn: () => {} } }));
import { createWriteGateway } from "../src/services/write-gateway.mjs";
import { createCategorySegment } from "../src/ui/directory/category-segment.mjs";
import { newItemRules } from "../src/core/items/new-rules.mjs";
import { readItemRules } from "../src/core/items/rules.mjs";
import { CAT_LIMITS } from "../src/core/categories/categories.mjs";
import { makeDoc, silentLogger, ForcedDeletion } from "./stubs.mjs";

const M = "buxaframework";

function setup(categories) {
  const item = makeDoc({ flags: { [M]: { item: { ...newItemRules({ rarity: "common" }), categories } } } }, { uuid: "Item.i" });
  item.id = "i";
  const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger: silentLogger() });
  const list = [...categories, "new"].map((id) => ({ id, name: id, color: "#9098a6" }));
  const env = { game: { user: { isGM: true }, i18n: { localize: (k) => k, format: (k) => k }, settings: { get: () => ({ schemaVersion: 1, list }) }, items: { contents: [] }, actors: { contents: [] } } };
  const seg = createCategorySegment({ env, gateway });
  const dir = { sel: new Set(), collection: { get: () => item }, _getDroppedEntryFromData: async () => item, render: () => {} };
  const event = { dataTransfer: { getData: () => JSON.stringify({ type: "Item", uuid: "Item.i" }) } };
  const row = { dataset: { bxfCat: "new" } };
  return { item, seg, dir, event, row };
}

describe("Categories tab: dropping an item on a category", () => {
  it("adds the category to an item with room", async () => {
    const { item, seg, dir, event, row } = setup(["a"]);
    await seg.drop(dir, row, event);
    expect(readItemRules(item._source.flags[M].item)?.categories).toEqual(["a", "new"]);
  });
  it("never writes past the per-item limit (that would make the item's whole setup unreadable)", async () => {
    const full = Array.from({ length: CAT_LIMITS.perItem }, (_, i) => `c${i}`);
    const { item, seg, dir, event, row } = setup(full);
    await seg.drop(dir, row, event);
    const rules = readItemRules(item._source.flags[M].item);
    expect(rules).not.toBeNull();
    expect(rules.categories).toEqual(full);
  });
});
