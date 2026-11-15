import { isPlainObject } from "../deep.mjs";
import { TREE_VERSION, TREE_LIMITS, readTree, readNode } from "./tree.mjs";

/**
 * Sharing tree parts (board 60 E). Pure.
 * - A tree as a .json file: { format: "buxa-skill-tree", version, tree } (nodes, links, groups, art paths, rewards by
 *   uuid; never who it is assigned to).
 * - Node templates (world setting): { schemaVersion, list: [{ id, name, node }] } (node without id / position).
 * - Copy / paste nodes within a tree or between trees, with the lines between them and their "node" needs.
 */
export const TREE_FILE = "buxa-skill-tree";
export const TEMPLATES_MAX = 60;

export function exportTree(tree) {
  return { format: TREE_FILE, version: TREE_VERSION, tree: { ...structuredClone(tree), assigned: [] } };
}

/** A .json file's text → { ok: true, tree } | { ok: false, reason: "not-json" | "not-a-tree" | "too-big" } */
export function importTree(text) {
  if (typeof text !== "string" || text.length > 20_000_000) return { ok: false, reason: "too-big" };
  let data;
  try { data = JSON.parse(text); } catch { return { ok: false, reason: "not-json" }; }
  if (!isPlainObject(data) || data.format !== TREE_FILE || !isPlainObject(data.tree)) return { ok: false, reason: "not-a-tree" };
  const tree = readTree({ ...data.tree, schemaVersion: TREE_VERSION });
  return tree ? { ok: true, tree: { ...tree, assigned: [] } } : { ok: false, reason: "not-a-tree" };
}

export function readTemplates(v) {
  const list = (isPlainObject(v) && v.schemaVersion === 1 && Array.isArray(v.list) ? v.list : []).slice(0, TEMPLATES_MAX).map((t) => {
    if (!isPlainObject(t) || typeof t.id !== "string") return null;
    const node = readNode("tpl", { ...t.node, x: 0, y: 0 });
    return node ? { id: t.id.slice(0, 32), name: typeof t.name === "string" && t.name.trim() ? t.name.slice(0, TREE_LIMITS.name) : node.label || "Template", node } : null;
  }).filter(Boolean);
  return { schemaVersion: 1, list };
}

/** A node saved as a template (its look, ranks, rewards, needs; not where it is). */
export function templateOf(node, id, name) {
  const { id: _i, x: _x, y: _y, start: _s, ...rest } = structuredClone(node);
  return { id, name: (name || node.label || "Template").slice(0, TREE_LIMITS.name), node: rest };
}

/** A clip of nodes: the nodes and the lines between them (for paste, here or in another tree). */
export function clipOf(tree, ids) {
  const set = new Set(ids.filter((id) => tree.nodes[id]));
  return { nodes: [...set].map((id) => structuredClone(tree.nodes[id])), links: tree.links.filter((l) => set.has(l.a) && set.has(l.b)).map((l) => ({ ...l })) };
}

/**
 * Paste a clip with new ids, shifted by dx / dy (or placed so its first node lands at `at`): its lines and the
 * "node" needs that point inside it follow the new ids; start marks are dropped. → { tree, ids }
 */
export function pasteClip(tree, clip, newId, { dx = 66, dy = 66, at = null } = {}) {
  const room = TREE_LIMITS.nodes - Object.keys(tree.nodes).length;
  const nodes = (clip?.nodes ?? []).slice(0, Math.max(0, room));
  if (!nodes.length) return { tree, ids: [] };
  const map = new Map(nodes.map((n) => [n.id, newId()]));
  const [ox, oy] = at ? [at[0] - nodes[0].x, at[1] - nodes[0].y] : [dx, dy];
  const added = {};
  for (const n of nodes) {
    const id = map.get(n.id);
    // A "node" need outside the clip keeps pointing at the tree it came from (pasted in another tree).
    const needs = (n.needs ?? []).map((x) => (x.kind !== "node" || x.treeId ? x : map.has(x.nodeId) ? { ...x, nodeId: map.get(x.nodeId) }
      : !tree.nodes[x.nodeId] && clip.from ? { ...x, treeId: clip.from } : x));
    added[id] = { ...structuredClone(n), id, x: Math.round(n.x + ox), y: Math.round(n.y + oy), start: false, needs };
  }
  const links = (clip.links ?? []).filter((l) => map.has(l.a) && map.has(l.b)).map((l) => ({ ...l, a: map.get(l.a), b: map.get(l.b) }));
  const room2 = TREE_LIMITS.links - tree.links.length;
  return { tree: { ...tree, nodes: { ...tree.nodes, ...added }, links: [...tree.links, ...links.slice(0, Math.max(0, room2))] }, ids: [...map.values()] };
}
