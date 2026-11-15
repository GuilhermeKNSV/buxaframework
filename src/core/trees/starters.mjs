import { defaultTree } from "./tree.mjs";
import { newNode, addNode, addGroup, ring, chain } from "./edit.mjs";

/**
 * Starter shapes for a new tree (board 63): ready layouts with empty nodes (no rewards yet: the GM drops skills,
 * items and effects on them from the editor's Library). Pure; newId() makes ids.
 * - "class": 3 branches of 5 nodes going down, each in its own group frame with a big capstone at the bottom.
 * - "web": a start node in the middle, a ring of 12 small nodes around it (both ways), and an outer ring of 18.
 */
export const STARTERS = Object.freeze(["class", "web"]);
const COLORS = ["#c96bd8", "#7cc8ff", "#e07a7a"];

export function starterTree(kind, name, newId) {
  let tree = defaultTree(name);
  if (kind === "class") {
    const STEP = 110;
    const start = newId();
    tree = addNode(tree, newNode(start, 0, -STEP, { start: true }));
    for (let b = 0; b < 3; b++) {
      const x = (b - 1) * 260;
      const c = chain(tree, 5, x, 0, STEP, newId, { down: true, color: COLORS[b] });
      tree = c.tree;
      tree = { ...tree, links: [...tree.links, { a: start, b: c.ids[0], both: false }] };
      const cap = newId();
      tree = addNode(tree, newNode(cap, x, 5 * STEP + 20, { size: "lg", color: COLORS[b] }));
      tree = addGroup(tree, { id: newId(), x: x - 90, y: -40, w: 180, h: 5 * STEP + 110, color: COLORS[b], name: "", bg: "", capstone: cap });
    }
    return tree;
  }
  if (kind === "web") {
    const start = newId();
    tree = addNode(tree, newNode(start, 0, 0, { start: true, size: "lg", shape: "round" }));
    const inner = ring(tree, 12, 0, 0, 220, newId, { shape: "round" });
    const outer = ring(inner.tree, 18, 0, 0, 420, newId, { shape: "round" });
    tree = outer.tree;
    const spokes = [];
    for (let i = 0; i < inner.ids.length; i += 3) spokes.push({ a: start, b: inner.ids[i], both: true });
    for (let i = 0; i < outer.ids.length; i += 3) spokes.push({ a: inner.ids[(i / 3) * 2 % inner.ids.length], b: outer.ids[i], both: true });
    return { ...tree, links: [...tree.links, ...spokes] };
  }
  return tree;
}
