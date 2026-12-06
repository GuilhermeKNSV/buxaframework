import { describe, it, expect } from "vitest";
import { shownRank } from "../src/ui/trees/editor-inspector.mjs";
import { patchRank } from "../src/core/trees/edit.mjs";

const node = (n) => ({ id: "a", ranks: Array.from({ length: n }, () => ({ cost: 1, rewards: [] })) });

describe("tree editor: the rank the panel edits", () => {
  it("stays inside the node's ranks after an undo took ranks away (edits are not lost)", () => {
    const draft = { nodes: { a: node(1) } };
    const sel = { nodes: ["a"] };
    // rankAt was 1 (second rank picked), then Ctrl+Z took that rank away: the panel shows rank 0 and must edit it.
    const r = shownRank(draft, sel, 1);
    expect(r).toBe(0);
    expect(patchRank(draft, "a", r, { cost: 5 }).nodes.a.ranks[0].cost).toBe(5);
  });
  it("keeps a rank that exists", () => {
    expect(shownRank({ nodes: { a: node(3) } }, { nodes: ["a"] }, 2)).toBe(2);
  });
  it("leaves rankAt alone without one picked node", () => {
    expect(shownRank({ nodes: {} }, { nodes: [] }, 2)).toBe(2);
  });
});
