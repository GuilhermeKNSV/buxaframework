import { describe, it, expect } from "vitest";
import { defaultTree, TREE_LIMITS } from "../src/core/trees/tree.mjs";
import { newNode, duplicate, ring, chain } from "../src/core/trees/edit.mjs";

// At the node limit, duplicate/ring/chain used to add lines to nodes that were never made.
const almostFull = (free) => {
  const nodes = {};
  for (let i = 0; i < TREE_LIMITS.nodes - free; i++) nodes[`n${i}`] = newNode(`n${i}`, i, 0);
  return { ...defaultTree("T"), nodes, links: [{ a: "n0", b: "n1", both: false }] };
};
const idGen = () => { let k = 0; return () => `x${k++}`; };
const dangling = (tree) => tree.links.filter((l) => !tree.nodes[l.a] || !tree.nodes[l.b]);

describe("tree edit at the node limit", () => {
  it("ring adds only lines between nodes it made", () => {
    const { tree, ids } = ring(almostFull(2), 6, 0, 0, 100, idGen());
    expect(ids).toHaveLength(2);
    expect(dangling(tree)).toEqual([]);
    expect(tree.links).toHaveLength(2);
  });
  it("chain adds only lines between nodes it made", () => {
    const { tree, ids } = chain(almostFull(1), 5, 0, 0, 50, idGen());
    expect(ids).toHaveLength(1);
    expect(dangling(tree)).toEqual([]);
    expect(tree.links).toHaveLength(1);
  });
  it("duplicate drops lines to copies that were not made", () => {
    const { tree, ids } = duplicate(almostFull(1), ["n0", "n1"], idGen());
    expect(ids).toHaveLength(1);
    expect(dangling(tree)).toEqual([]);
  });
});
