import { capstoneGroup, graphOf, groupNodes } from "./tree.mjs";
import { increaseTarget } from "./rewards.mjs";

/**
 * What is wrong with a skill tree (board 134). Pure. The editor lists these and jumps to each one; none stops a save.
 * ctx: { exists(uuid) → bool, treeExists(id) → bool }
 * kinds: "no-start" · "unreachable" (no line leads to it from a start node) · "empty" (gives nothing; a start node that leads on may) ·
 *   "missing" (a skill, item, tree or journal that is gone) · "pick" (a reward or a need nobody filled in) ·
 *   "stacked" (two nodes in the same place) · "free-alone" (a group's free node with no other node in the group)
 * → [{ kind, node?, group? }]
 */
const NEEDS_UUID = ["item", "skill", "effect", "exchange", "upgrade", "remove", "journal", "dna"];

export function reachableNodes(tree) {
  const { out } = graphOf(tree);
  const queue = Object.values(tree.nodes).filter((n) => n.start || capstoneGroup(tree, n.id)).map((n) => n.id);
  const seen = new Set(queue);
  while (queue.length) for (const to of out.get(queue.pop()) ?? []) if (!seen.has(to)) { seen.add(to); queue.push(to); }
  return seen;
}

export function checkTree(tree, { exists = () => true, treeExists = () => true } = {}) {
  const nodes = Object.values(tree.nodes);
  const out = [];
  if (!nodes.length) return out;
  if (!nodes.some((n) => n.start)) out.push({ kind: "no-start" });
  const reached = reachableNodes(tree);
  const spots = new Map();
  for (const n of nodes) {
    const rewards = n.ranks.flatMap((r) => r.rewards);
    if (!n.start && !reached.has(n.id)) out.push({ kind: "unreachable", node: n.id });
    if (!rewards.length && !(n.start && graphOf(tree).out.has(n.id))) out.push({ kind: "empty", node: n.id });
    const uuids = [...rewards.flatMap((w) => [w.uuid, w.to, w.from]), ...n.needs.map((x) => x.uuid)].filter(Boolean);
    const trees = [...rewards, ...n.needs].filter((x) => x.kind === "tree" || (x.kind === "node" && x.treeId)).map((x) => x.treeId).filter(Boolean);
    if (uuids.some((u) => !exists(u)) || trees.some((t) => !treeExists(t))) out.push({ kind: "missing", node: n.id });
    const open = rewards.some((w) => (NEEDS_UUID.includes(w.kind) && !w.uuid) || (["exchange", "upgrade"].includes(w.kind) && !w.to) || (w.kind === "tree" && !w.treeId) || (w.kind === "stat" && !increaseTarget(w.target)))
      || n.needs.some((x) => (["item", "dna", "quest"].includes(x.kind) && !x.uuid) || (x.kind === "node" && !x.nodeId) || (x.kind === "tree" && !x.treeId) || (x.kind === "class" && !x.names.length));
    if (open) out.push({ kind: "pick", node: n.id });
    const at = `${Math.round(n.x / 8)},${Math.round(n.y / 8)}`;
    if (spots.has(at)) out.push({ kind: "stacked", node: n.id }); else spots.set(at, n.id);
  }
  for (const g of tree.groups) if (g.capstone && groupNodes(tree, g).filter((id) => id !== g.capstone && !capstoneGroup(tree, id)).length === 0) out.push({ kind: "free-alone", group: g.id });
  return out;
}
