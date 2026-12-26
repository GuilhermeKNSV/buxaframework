import { TREE_LIMITS, TEXT_SIZES } from "./tree.mjs";
import { GRID, addNode, connect, moveNodes, newNode, nodeFromThing, patchNode, snap } from "./edit.mjs";

/**
 * Quicker ways to build a skill tree (board 134). Pure: every function takes a tree and gives a new one.
 */
export const STEP = 110;
export const SIDES = Object.freeze({ up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] });

const near = (tree, x, y, gap = 60) => Object.values(tree.nodes).some((n) => Math.abs(n.x - x) < gap && Math.abs(n.y - y) < gap);

/** The first free place from a node towards a side: straight ahead, then beside it. */
function freeSpot(tree, from, [dx, dy]) {
  const sizeGap = STEP + (["lg", "xl"].includes(from.size) ? 22 : 0);
  for (let far = 1; far <= 3; far++) {
    for (const off of [0, 1, -1, 2, -2, 3, -3]) {
      const x = snap(from.x + dx * sizeGap * far + (dx ? 0 : off * STEP), GRID);
      const y = snap(from.y + dy * sizeGap * far + (dy ? 0 : off * STEP), GRID);
      if (!near(tree, x, y)) return [x, y];
    }
  }
  return [snap(from.x + dx * sizeGap * 4, GRID), snap(from.y + dy * sizeGap * 4, GRID)];
}

/** The "+" around a node: the next node with the same look, already linked from it. → { tree, id | null } */
export function growNode(tree, id, side, newId) {
  const from = tree.nodes[id];
  if (!from || !SIDES[side] || Object.keys(tree.nodes).length >= TREE_LIMITS.nodes) return { tree, id: null };
  const [x, y] = freeSpot(tree, from, SIDES[side]);
  const made = newId();
  const next = addNode(tree, newNode(made, x, y, { size: from.size, shape: from.shape, color: from.color, rarity: from.rarity }));
  return { tree: connect(next, id, made, "to"), id: made };
}

/** Several things dropped at once: a finished node each, one under the other, linked in order (from a node when given). */
export function branchOf(tree, things, x, y, newId, from = null) {
  let next = tree;
  let last = from;
  const ids = [];
  for (const [i, thing] of things.entries()) {
    if (Object.keys(next.nodes).length >= TREE_LIMITS.nodes) break;
    const id = newId();
    next = addNode(next, nodeFromThing(id, snap(x, GRID), snap(y + i * STEP, GRID), thing));
    if (last) next = connect(next, last, id, "to");
    last = id;
    ids.push(id);
  }
  return { tree: next, ids };
}

const pickNodes = (tree, ids) => ids.map((id) => tree.nodes[id]).filter(Boolean);
const placed = (tree, spots) => ({ ...tree, nodes: { ...tree.nodes, ...Object.fromEntries(spots.map(([n, x, y]) => [n.id, { ...n, x: Math.round(x), y: Math.round(y) }])) } });
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;

/** Put nodes on one row ("row") or one column ("column"). */
export function alignNodes(tree, ids, how) {
  const nodes = pickNodes(tree, ids);
  if (nodes.length < 2) return tree;
  const at = snap(mean(nodes.map((n) => (how === "row" ? n.y : n.x))), GRID);
  return placed(tree, nodes.map((n) => (how === "row" ? [n, n.x, at] : [n, at, n.y])));
}

/** The same distance between nodes, along the direction they are most spread in. */
export function spreadNodes(tree, ids) {
  const nodes = pickNodes(tree, ids);
  if (nodes.length < 3) return tree;
  const range = (k) => Math.max(...nodes.map((n) => n[k])) - Math.min(...nodes.map((n) => n[k]));
  const k = range("x") >= range("y") ? "x" : "y";
  const sorted = [...nodes].sort((a, b) => a[k] - b[k]);
  const start = sorted[0][k];
  const gap = (sorted.at(-1)[k] - start) / (sorted.length - 1);
  return placed(tree, sorted.map((n, i) => (k === "x" ? [n, start + i * gap, n.y] : [n, n.x, start + i * gap])));
}

/** Close values become one line; lines sit a whole number of steps apart. */
function lines(values, gap) {
  const sorted = [...new Set(values)].sort((a, b) => a - b);
  const rows = [];
  for (const v of sorted) { const row = rows.at(-1); if (row && v - row.at(-1) <= gap) row.push(v); else rows.push([v]); }
  const to = new Map();
  let at = null;
  let before = null;
  for (const row of rows) {
    const c = mean(row);
    at = at === null ? snap(c, GRID) : at + Math.max(1, Math.round((c - before) / STEP)) * STEP;
    before = c;
    for (const v of row) to.set(v, at);
  }
  return to;
}

/** Crooked rows and columns made straight, the same distance apart. Nodes that would land on each other keep their place. */
export function tidyNodes(tree, ids) {
  const nodes = pickNodes(tree, ids);
  if (nodes.length < 2) return tree;
  const ys = lines(nodes.map((n) => n.y), STEP * 0.4);
  const xs = lines(nodes.map((n) => n.x), STEP * 0.3);
  const spots = nodes.map((n) => [n, xs.get(n.x), ys.get(n.y)]);
  const count = new Map();
  for (const [, x, y] of spots) count.set(`${x},${y}`, (count.get(`${x},${y}`) ?? 0) + 1);
  return placed(tree, spots.map(([n, x, y]) => (count.get(`${x},${y}`) > 1 ? [n, n.x, y] : [n, x, y])));
}

/** Left and right swapped, inside the space the nodes take. */
export function flipNodes(tree, ids) {
  const nodes = pickNodes(tree, ids);
  if (nodes.length < 2) return tree;
  const sum = Math.min(...nodes.map((n) => n.x)) + Math.max(...nodes.map((n) => n.x));
  return placed(tree, nodes.map((n) => [n, sum - n.x, n.y]));
}

/** What "copy look" and "copy what it gives" carry from one node to others. */
export const lookOf = (n) => ({ size: n.size, shape: n.shape, color: n.color, rarity: n.rarity });
export const givesOf = (n) => structuredClone({ ranks: n.ranks, grow: n.grow });
export const patchMany = (tree, ids, patch) => ids.reduce((t, id) => patchNode(t, id, structuredClone(patch)), tree);

// --- words on the board ----------------------------------------------------------------------------------------------
export const TEXT_PX = Object.freeze({ sm: 16, md: 24, lg: 40 });
export const addText = (tree, text) => ((tree.texts ?? []).length >= TREE_LIMITS.texts ? tree : { ...tree, texts: [...(tree.texts ?? []), { size: TEXT_SIZES[1], color: "#e6e9f0", ...text }] });
export const patchText = (tree, id, patch) => ({ ...tree, texts: (tree.texts ?? []).map((t) => (t.id === id ? { ...t, ...patch } : t)) });
export const deleteText = (tree, id) => ({ ...tree, texts: (tree.texts ?? []).filter((t) => t.id !== id) });
/** The words at a place, or null (their width guessed from the letters). */
export function textAt(tree, x, y) {
  return [...(tree.texts ?? [])].reverse().find((t) => { const px = TEXT_PX[t.size]; return Math.abs(y - t.y) <= px * 0.7 && Math.abs(x - t.x) <= Math.max(px, t.text.length * px * 0.26); }) ?? null;
}

/** Move a whole group with the nodes in it (the frame alone moves with Alt, as before). */
export const moveGroup = (tree, group, ids, dx, dy) => ({ ...moveNodes(tree, ids, dx, dy, 0), groups: tree.groups.map((g) => (g.id === group.id ? { ...g, x: group.x + dx, y: group.y + dy } : g)) });
