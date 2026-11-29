import { describe, it, expect } from "vitest";
import { foggedNodes } from "../src/core/trees/fog.mjs";
import { readTree } from "../src/core/trees/tree.mjs";
import { emptyProgress, nodeState } from "../src/core/trees/progress.mjs";

// s ─ a ─ b ─ c ─ d      s is the start node
//         └ e ─ f        e has its own rule (1 ahead) from b on
const node = (id, x, extra = {}) => ({ id, x, y: 0, ranks: [{ cost: 1, rewards: [] }], ...extra });
const make = (treeFog, eFog) => readTree({
  schemaVersion: 1, name: "T", fog: treeFog,
  nodes: { s: node("s", 0, { start: true }), a: node("a", 1), b: node("b", 2), c: node("c", 3), d: node("d", 4), e: node("e", 5, { fog: eFog }), f: node("f", 6), g: node("g", 7) },
  links: [{ a: "s", b: "a" }, { a: "a", b: "b" }, { a: "b", b: "c" }, { a: "c", b: "d" }, { a: "b", b: "e" }, { a: "e", b: "f" }, { a: "f", b: "g" }]
});

describe("show only N nodes ahead (board 91)", () => {
  it("off: nothing is hidden by it", () => {
    expect([...foggedNodes(make(undefined), emptyProgress())]).toEqual([]);
  });
  it("the whole tree: only N steps from the start and learned nodes", () => {
    const t = make({ on: true, ahead: 1 });
    expect([...foggedNodes(t, emptyProgress())].sort()).toEqual(["b", "c", "d", "e", "f", "g"]);
    const p = { ...emptyProgress(), ranks: { s: 1, a: 1 } };
    expect([...foggedNodes(t, p)].sort()).toEqual(["c", "d", "e", "f", "g"]);
    expect(nodeState(t, emptyProgress(), "c", { pointsLeft: 5 })).toMatchObject({ state: "hidden", reason: "fog", show: true });
  });
  it("from one node on: the nodes after it use its number, the rest of the tree its own", () => {
    const t = make({ on: true, ahead: 3 }, { on: true, ahead: 1 });
    const p = { ...emptyProgress(), ranks: { s: 1, a: 1, b: 1 } };
    // e is 1 step away (shown); f is 2 (behind e's rule of 1: "?"); c, d use the tree's 3 (shown).
    expect([...foggedNodes(t, p)].sort()).toEqual(["f", "g"]);
  });
});

import { patchLink, relink, setLinkType } from "../src/core/trees/edit.mjs";
describe("editing a line (owner 2026-11-29)", () => {
  const t = () => make(undefined);
  it("colour, style and width are kept, cleared with null, and survive a type change", () => {
    let x = patchLink(t(), 0, { color: "#FF0000", style: "dashed", width: "thick" });
    expect(x.links[0]).toMatchObject({ a: "s", b: "a", color: "#ff0000", style: "dashed", width: "thick" });
    x = setLinkType(x, 0, "both");
    expect(x.links[0]).toMatchObject({ both: true, color: "#ff0000" });
    x = patchLink(x, 0, { color: null, style: "solid" });
    expect(x.links[0].color).toBeUndefined();
    expect(x.links[0].style).toBeUndefined();
    expect(readTree({ ...x, schemaVersion: 1 }).links[0]).toMatchObject({ width: "thick" });
  });
  it("an end moves to another node, never onto itself or onto a pair already joined", () => {
    expect(relink(t(), 0, "b", "c").links[0]).toMatchObject({ a: "s", b: "c" });
    expect(relink(t(), 0, "b", "s")).toEqual(t());
    expect(relink(t(), 0, "b", "b").links[0]).toMatchObject({ a: "s", b: "b" });
    expect(relink(t(), 1, "b", "s").links[1]).toMatchObject({ a: "a", b: "b" });
  });
});
