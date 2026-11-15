import { isPlainObject } from "../deep.mjs";
import { graphOf } from "./tree.mjs";

/**
 * Progress in a skill tree (board 59). Pure.
 * progress = { schemaVersion, gm: points the GM gave, item: points from items, ranks: { nodeId: n },
 *              ledger: [{ node, rank, did: [record] }] }  (did: what a rank's rewards changed, for an exact refund)
 * Individual trees keep it per character (actor flag `trees.by[treeId]`); shared trees keep one on the tree.
 */
export const PROGRESS_VERSION = 1;

export function emptyProgress() {
  return { schemaVersion: PROGRESS_VERSION, gm: 0, item: 0, ranks: {}, ledger: [] };
}

export function readProgress(p) {
  if (!isPlainObject(p) || p.schemaVersion !== PROGRESS_VERSION) return emptyProgress();
  const ranks = {};
  for (const [k, v] of Object.entries(isPlainObject(p.ranks) ? p.ranks : {})) if (Number.isInteger(v) && v > 0 && v <= 20) ranks[k] = v;
  return {
    schemaVersion: PROGRESS_VERSION,
    gm: Number.isInteger(p.gm) ? Math.max(-9999, Math.min(9999, p.gm)) : 0,
    item: Number.isInteger(p.item) && p.item >= 0 ? Math.min(9999, p.item) : 0,
    ranks,
    ledger: Array.isArray(p.ledger) ? p.ledger.filter((e) => isPlainObject(e) && typeof e.node === "string" && Number.isInteger(e.rank)) : []
  };
}

/** Points from levels: `points` every `every` levels (level 5 with every 5 → 1). */
export const levelPoints = (tree, level) => (tree.earn.levels.on && Number.isInteger(level) && level > 0 ? Math.floor(level / tree.earn.levels.every) * tree.earn.levels.points : 0);

/**
 * Points spent: what each learned rank cost when it was learned (kept in the ledger), so a later change of a node's
 * cost, or a node removed by the GM, never gives or takes points silently. Ranks with no ledger cost use today's.
 */
export function spentPoints(tree, prog) {
  let total = 0;
  const counted = new Map();
  for (const e of prog.ledger) {
    if (!Number.isInteger(e.cost)) continue;
    total += e.cost;
    counted.set(e.node, (counted.get(e.node) ?? 0) + 1);
  }
  for (const [id, n] of Object.entries(prog.ranks)) {
    const node = tree.nodes[id];
    if (!node) continue;
    for (let r = counted.get(id) ?? 0; r < Math.min(n, node.ranks.length); r++) total += node.ranks[r].cost;
  }
  return total;
}

/** Points earned and left. level: the character's level (shared trees: the lowest level among the assigned). */
export function pointsOf(tree, prog, level) {
  const earned = levelPoints(tree, level) + (tree.earn.gm ? prog.gm : 0) + prog.item;
  const spent = spentPoints(tree, prog);
  return { earned, spent, left: earned - spent };
}

/** Is a node on a learned path? A start node always is; otherwise one node leading to it must be learned. */
export function onPath(tree, prog, id) {
  const node = tree.nodes[id];
  if (!node) return false;
  if (node.start) return true;
  return (graphOf(tree).into.get(id) ?? []).some((a) => (prog.ranks[a] ?? 0) > 0);
}

/**
 * Do the node's needs hold? ctx: { level, hasItem(uuid), learnedTree(treeId) } → [{ need, ok }]
 */
export function needsOf(node, ctx) {
  return node.needs.map((need) => ({
    need,
    ok: need.kind === "level" ? (ctx.level ?? 0) >= need.min
      : need.kind === "item" ? ctx.hasItem?.(need.uuid) === true
        : ctx.learnedTree?.(need.treeId) === true
  }));
}

/**
 * How a node shows and whether its next rank can be learned.
 * → { state: "learned" | "maxed" | "can" | "locked" | "hidden", rank, max, next: { cost } | null, reason, needs }
 * reason: "max" | "path" | "needs" | "points" | null
 */
export function nodeState(tree, prog, id, ctx) {
  const node = tree.nodes[id];
  const rank = prog.ranks[id] ?? 0;
  const max = node.ranks.length;
  const needs = needsOf(node, ctx);
  const needsOk = needs.every((n) => n.ok);
  const path = onPath(tree, prog, id);
  // Board 60: an exclusive choice already made on the other end of an "or" link.
  const chosen = rank === 0 ? (graphOf(tree).excl.get(id) ?? []).find((o) => (prog.ranks[o] ?? 0) > 0) ?? null : null;
  if (chosen) return { state: "locked", rank, max, next: { cost: node.ranks[0].cost }, reason: "excluded", excludedBy: chosen, needs };
  if (rank === 0 && node.hidden !== "no" && !(needsOk && path)) return { state: "hidden", rank, max, next: null, reason: "needs", needs, show: node.hidden === "shape" };
  if (rank >= max) return { state: "maxed", rank, max, next: null, reason: "max", needs };
  const next = { cost: node.ranks[rank].cost };
  const left = ctx.pointsLeft ?? Infinity;
  const reason = !path ? "path" : !needsOk ? "needs" : left < next.cost ? "points" : null;
  return { state: reason ? (rank > 0 ? "learned" : "locked") : rank > 0 ? "learned" : "can", rank, max, next, reason, needs, canLearn: !reason };
}

/** One more rank of a node (the caller has checked nodeState). → new progress */
export function withRank(prog, id, did = [], extra = {}) {
  const rank = (prog.ranks[id] ?? 0) + 1;
  return { ...prog, ranks: { ...prog.ranks, [id]: rank }, ledger: [...prog.ledger, { node: id, rank, did, ...extra }] };
}

/**
 * Can the last rank of a node be refunded? Not if a learned node would be cut off from every start node.
 * → { ok: true, entry } | { ok: false, reason: "none" | "needed" }
 */
export function canRefund(tree, prog, id) {
  const rank = prog.ranks[id] ?? 0;
  if (rank === 0) return { ok: false, reason: "none" };
  if (rank > 1) return { ok: true, entry: lastEntry(prog, id, rank) };
  const learned = new Set(Object.keys(prog.ranks).filter((k) => k !== id && tree.nodes[k]));
  const { out } = graphOf(tree);
  const reached = new Set();
  const queue = [...learned].filter((k) => tree.nodes[k].start);
  for (const k of queue) reached.add(k);
  while (queue.length) {
    const k = queue.shift();
    for (const n of out.get(k) ?? []) if (learned.has(n) && !reached.has(n)) { reached.add(n); queue.push(n); }
  }
  return reached.size === learned.size ? { ok: true, entry: lastEntry(prog, id, rank) } : { ok: false, reason: "needed" };
}

const lastEntry = (prog, id, rank) => [...prog.ledger].reverse().find((e) => e.node === id && e.rank === rank) ?? null;

/** The progress after refunding the last rank of a node (its ledger entry goes too). */
export function withoutRank(prog, id) {
  const rank = prog.ranks[id] ?? 0;
  const ranks = { ...prog.ranks };
  if (rank <= 1) delete ranks[id]; else ranks[id] = rank - 1;
  const at = prog.ledger.map((e) => e.node === id && e.rank === rank).lastIndexOf(true);
  return { ...prog, ranks, ledger: at < 0 ? prog.ledger : [...prog.ledger.slice(0, at), ...prog.ledger.slice(at + 1)] };
}

/**
 * The cheapest way to reach a node (board 60, path planning): the nodes still to learn, in order, from a learned node
 * or a start node, avoiding nodes an exclusive choice has locked. Cost counts each node's next rank.
 * → { ids: [nodeId], cost } | null (unreachable)
 */
export function pathTo(tree, prog, target) {
  if (!tree.nodes[target]) return null;
  const { into, excl } = graphOf(tree);
  const learned = (id) => (prog.ranks[id] ?? 0) > 0;
  const blocked = (id) => !learned(id) && (excl.get(id) ?? []).some(learned);
  if (learned(target)) return { ids: [], cost: 0 };
  if (blocked(target)) return null;
  const cost = (id) => tree.nodes[id].ranks[0]?.cost ?? 0;
  // Cheapest path backwards from the target to something learnable from (Dijkstra; small arrays are enough).
  const dist = new Map([[target, cost(target)]]);
  const next = new Map();
  const open = [target];
  let best = null;
  while (open.length) {
    open.sort((a, b) => dist.get(a) - dist.get(b));
    const id = open.shift();
    const d = dist.get(id);
    if (best && d >= best.d) break;
    const from = into.get(id) ?? [];
    if (tree.nodes[id].start || from.some(learned)) { if (!best || d < best.d) best = { id, d }; continue; }
    for (const p of from) {
      if (learned(p) || blocked(p) || !tree.nodes[p]) continue;
      const nd = d + cost(p);
      if (nd < (dist.get(p) ?? Infinity)) { dist.set(p, nd); next.set(p, id); open.push(p); }
    }
  }
  if (!best) return null;
  const ids = [];
  for (let id = best.id; id; id = next.get(id)) ids.push(id);
  return { ids, cost: best.d };
}
