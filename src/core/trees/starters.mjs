import { defaultTree } from "./tree.mjs";
import { newNode, addNode, addGroup, ring, chain } from "./edit.mjs";

/**
 * The shapes a new skill tree can start from (board 63; board 134: six shapes, each with its own numbers). Pure.
 * starterTree(kind, name, newId, { branches, nodes }) → a tree of empty nodes, laid out and linked.
 */
const COLORS = ["#e0672a", "#c96bd8", "#5aa9f0", "#5fc27e", "#e0b44a", "#e07a7a", "#7cc8ff", "#b0b8c8"];
const STEP = 110;

/** What each shape asks for: [smallest, largest, start]. No numbers: nothing to ask. */
export const SHAPES_NEW = Object.freeze({
  class: { branches: [1, 8, 3], nodes: [3, 12, 5] },
  tiers: { branches: [2, 8, 3], nodes: [2, 10, 4] },
  web: { branches: [6, 24, 12], nodes: [1, 4, 2] },
  crossroads: { branches: [2, 6, 3], nodes: [2, 8, 3] },
  ladder: { nodes: [2, 20, 6] },
  blank: {}
});
const within = (v, [min, max, def]) => (Number.isInteger(v) ? Math.max(min, Math.min(max, v)) : def);

/** A column of nodes with its frame and, at the end, the big node its group gives for free. */
function branch(tree, x, y, count, color, newId) {
  const c = chain(tree, count - 1, x, y, STEP, newId, { down: true, color });
  const cap = newId();
  const next = addNode(c.tree, newNode(cap, x, y + (count - 1) * STEP + 20, { size: "lg", color }));
  return { ids: c.ids, tree: addGroup(next, { id: newId(), x: x - 90, y: y - 60, w: 180, h: count * STEP + 40, color, name: "", bg: "", capstone: cap }) };
}

const link = (tree, a, b, both = false) => ({ ...tree, links: [...tree.links, { a, b, both }] });

const MAKE = {
  blank: (tree) => tree,
  class(tree, { branches, nodes }, newId) {
    const start = newId();
    let next = addNode(tree, newNode(start, 0, -STEP - 20, { start: true, shape: "round" }));
    for (let b = 0; b < branches; b++) {
      const r = branch(next, (b - (branches - 1) / 2) * 260, 0, nodes, COLORS[b % COLORS.length], newId);
      next = link(r.tree, start, r.ids[0]);
    }
    return next;
  },
  // Rows: every row opens after points were spent in the rest of the tree.
  tiers(tree, { branches, nodes }, newId) {
    let next = tree;
    const w = branches * STEP + 60;
    for (let r = 0; r < nodes; r++) {
      const color = COLORS[r % COLORS.length];
      next = addGroup(next, { id: newId(), x: -w / 2, y: r * 150 - 65, w, h: 130, color, name: "", bg: "", openSpent: r * branches });
      for (let i = 0; i < branches; i++) next = addNode(next, newNode(newId(), (i - (branches - 1) / 2) * STEP, r * 150 + 8, { color, start: true, size: r === nodes - 1 ? "md" : "sm" }));
    }
    return next;
  },
  web(tree, { branches, nodes }, newId) {
    const start = newId();
    let next = addNode(tree, newNode(start, 0, 0, { start: true, size: "lg", shape: "round" }));
    let inner = null;
    for (let r = 1; r <= nodes; r++) {
      const count = Math.round(branches * (1 + (r - 1) * 0.5));
      const made = ring(next, count, 0, 0, Math.max(200 * r, (count * 62) / (Math.PI * 2)), newId, { shape: "round", color: COLORS[r % COLORS.length] });
      next = made.tree;
      if (!inner) for (let i = 0; i < count; i += 3) next = link(next, start, made.ids[i], true);
      else for (let i = 0; i < made.ids.length; i += 3) next = link(next, inner[Math.round((i / made.ids.length) * inner.length) % inner.length], made.ids[i], true);
      inner = made.ids;
    }
    return next;
  },
  // One way in, then a choice: learning the first node of a path closes the others.
  crossroads(tree, { branches, nodes }, newId) {
    const start = newId();
    const fork = newId();
    let next = addNode(tree, newNode(start, 0, -2 * STEP - 40, { start: true, shape: "round" }));
    next = link(addNode(next, newNode(fork, 0, -STEP - 20)), start, fork);
    const firsts = [];
    for (let b = 0; b < branches; b++) {
      const r = chain(next, nodes, (b - (branches - 1) / 2) * 220, 0, STEP, newId, { down: true, color: COLORS[b % COLORS.length] });
      next = link(r.tree, fork, r.ids[0]);
      next = { ...next, nodes: { ...next.nodes, [r.ids[0]]: { ...next.nodes[r.ids[0]], size: "lg", shape: "diamond" } } };
      firsts.push(r.ids[0]);
    }
    for (let i = 0; i < firsts.length; i++) for (let j = i + 1; j < firsts.length; j++) next = { ...next, links: [...next.links, { a: firsts[i], b: firsts[j], both: false, or: true }] };
    return next;
  },
  ladder(tree, { nodes }, newId) {
    const r = chain(tree, nodes, 0, 0, STEP, newId, { down: true });
    const first = r.ids[0];
    const last = r.ids.at(-1);
    return { ...r.tree, nodes: { ...r.tree.nodes, [first]: { ...r.tree.nodes[first], start: true, shape: "round" }, [last]: { ...r.tree.nodes[last], size: "lg" } } };
  }
};

export function starterTree(kind, name, newId, o = {}) {
  const shape = Object.hasOwn(SHAPES_NEW, kind) ? kind : "blank";
  const ask = SHAPES_NEW[shape];
  return MAKE[shape](defaultTree(name), Object.fromEntries(Object.entries(ask).map(([k, range]) => [k, within(o[k], range)])), newId);
}
