import { TREE_LIMITS } from "./tree.mjs";
import * as E from "./edit.mjs";

/**
 * Editing a node's ranks while "each rank after" makes ranks 2 and up from rank 1 (board 134). Pure.
 * A change to rank 1 is followed by the others; a later rank changed by hand is its own from then on.
 */
const amountOf = (w) => (w?.kind === "stat" ? w.value : w?.kind === "money" ? w.amount : null);

export function afterRank(tree, id, rank) {
  const n = tree.nodes[id];
  if (!n?.grow) return tree;
  return rank > 0 ? E.patchNode(tree, id, { grow: undefined }) : E.grown(tree, id);
}

/** One more reward on a rank; on rank 1 an amount grows by the same on every rank after. */
export function giveTo(tree, id, rank, reward) {
  const n = tree.nodes[id];
  const next = E.addReward(tree, id, rank, reward);
  if (next === tree) return tree;
  const by = amountOf(reward);
  const grow = n.grow && rank === 0 && by ? { ...n.grow, by: { ...n.grow.by, [n.ranks[0].rewards.length]: by } } : n.grow;
  return afterRank(E.patchNode(next, id, { grow }), id, rank);
}
export function takeFrom(tree, id, rank, i) {
  const n = tree.nodes[id];
  if (!n?.ranks[rank]?.rewards[i]) return tree;
  const next = E.removeReward(tree, id, rank, i);
  return afterRank(rank === 0 && n.grow ? E.patchNode(next, id, { grow: E.dropGrow(n.grow, i) }) : next, id, rank);
}
/** Change a reward; an amount that grew by its own size keeps doing so. */
export function changeReward(tree, id, rank, i, patch) {
  const n = tree.nodes[id];
  const was = n?.ranks[rank]?.rewards[i];
  if (!was) return tree;
  let next = E.patchReward(tree, id, rank, i, patch);
  const now = amountOf(next.nodes[id].ranks[rank].rewards[i]);
  if (rank === 0 && n.grow && now !== null && n.grow.by[i] === amountOf(was)) next = E.patchNode(next, id, { grow: { ...n.grow, by: { ...n.grow.by, [i]: now } } });
  return afterRank(next, id, rank);
}
export const changeRank = (tree, id, rank, patch) => afterRank(E.patchRank(tree, id, rank, patch), id, rank);

/** One more rank: made from rank 1 while the ranks grow (a node's second rank starts that), else a copy of the last. */
export function moreRanks(tree, id) {
  const n = tree.nodes[id];
  if (!n || n.ranks.length >= TREE_LIMITS.ranks) return tree;
  if (n.ranks.length === 1 || n.grow) return E.grown(E.patchNode(tree, id, { grow: n.grow ?? E.growOf(n) }), id, n.ranks.length + 1);
  return E.addRankCopy(tree, id);
}
export function fewerRanks(tree, id, rank) {
  const n = tree.nodes[id];
  if (!n || n.ranks.length <= 1) return tree;
  if (n.grow) return E.grown(tree, id, n.ranks.length - 1);
  return E.removeRank(tree, id, rank);
}
/** "Each rank after" on (ranks 2+ made again from rank 1) or off (each rank its own). */
export function switchGrow(tree, id) {
  const n = tree.nodes[id];
  if (!n) return tree;
  return n.grow ? E.patchNode(tree, id, { grow: undefined }) : E.grown(E.patchNode(tree, id, { grow: E.growOf(n) }), id);
}
export function changeGrow(tree, id, patch) {
  const n = tree.nodes[id];
  if (!n?.grow) return tree;
  return E.grown(E.patchNode(tree, id, { grow: { cost: patch.cost ?? n.grow.cost, by: { ...n.grow.by, ...(patch.by ?? {}) } } }), id);
}
