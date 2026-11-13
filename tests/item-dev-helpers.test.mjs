import { describe, it, expect, vi } from "vitest";
import { createItemDevHelpers } from "../src/services/item-dev-helpers.mjs";

describe("item dev helpers (moved out of main.mjs)", () => {
  it("makeStackable keeps an existing key and validates; players get nothing", async () => {
    const gateway = { updateFlag: vi.fn(async (_i, _k, produce) => ({ ok: true, value: produce() })) };
    const h = createItemDevHelpers({ gateway, isGM: () => true, randomId: () => "ABCDEFGHIJKL" });
    const item = { _source: { flags: {} } };
    const r = await h.makeStackable(item, 20);
    expect(r.value.stack).toEqual({ key: "stkABCDEFGHIJKL", max: 20 });
    const p = createItemDevHelpers({ gateway, isGM: () => false, randomId: () => "x" });
    expect(await p.makeStackable(item)).toBeNull();
  });
});
