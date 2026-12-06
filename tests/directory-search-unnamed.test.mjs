import { describe, it, expect } from "vitest";
import { searchDocs } from "../src/core/directory/model.mjs";

// A document with no name must not match the words "undefined" or "null".
describe("searchDocs: unnamed documents", () => {
  it("does not match the text of a missing name", () => {
    const docs = [{ id: "a" }, { id: "b", name: null }, { id: "c", name: "Null Blade" }];
    expect([...searchDocs(docs, "undefined")]).toEqual([]);
    expect([...searchDocs(docs, "null")]).toEqual(["c"]);
  });
});
