import { describe, it, expect } from "vitest";
import { indexFolders, canMoveFolder } from "../src/core/directory/model.mjs";

// Corrupt data: b and c are each other's parent. Measuring b's height must not recurse forever.
describe("canMoveFolder: corrupt parent loops", () => {
  it("answers instead of overflowing the stack", () => {
    const f = (id, parent = null) => ({ id, parent, type: "Item", sort: 0, name: id, flag: null });
    const ix = indexFolders([f("a"), f("b", "c"), f("c", "b")], "Item");
    expect(canMoveFolder(ix, "b", "a")).toEqual({ ok: true });
    expect(canMoveFolder(ix, "b", "a", { maxDepth: 2 })).toEqual({ ok: false, reason: "depth" });
  });
});
