import { describe, it, expect } from "vitest";
import { savedOver } from "../src/core/trees/edit.mjs";
import { defaultTree } from "../src/core/trees/tree.mjs";

// Bug hunt (2026-12-06): each test failed before its fix.
describe("tree editor Save keeps what the editor does not own", () => {
  it("keeps who has the tree and its progress mode as stored now, not as they were when the editor opened", () => {
    const opened = { ...defaultTree(), name: "Old", assigned: ["a1"], progress: "individual" };
    const draft = { ...opened, name: "Renamed" };
    const stored = { ...opened, assigned: ["a1", "a2"], progress: "shared" };
    const out = savedOver(draft, stored);
    expect(out.name).toBe("Renamed");
    expect(out.assigned).toEqual(["a1", "a2"]);
    expect(out.progress).toBe("shared");
  });
});
