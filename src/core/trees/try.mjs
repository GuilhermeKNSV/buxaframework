import { canRefund, capstonesReady, currencyPoints, emptyProgress, nodeState, pointsOf, withRank, withoutRank } from "./progress.mjs";

/**
 * "Try it" (board 134). Pure. The draft played by a made-up character: a level and its own progress, kept by the
 * editor and never written anywhere. Needs the tree itself can answer (level, nodes, points spent) count; an item, a
 * class, an attribute, DNA, a quest or another tree is taken as had.
 */
const YES = { hasItem: () => true, hasClass: () => true, hasDna: () => true, questDone: () => true, learnedTree: () => true, attr: () => Infinity, nodeRank: () => 1 };

export const tryStart = (level = 1) => ({ level, prog: emptyProgress() });

/** → { states, points, currencies, prog, level } (the shape trees.view gives) */
export function tryView(tree, { level, prog }) {
  const points = pointsOf(tree, prog, level);
  const currencies = currencyPoints(tree, prog, level);
  const ctx = { ...YES, level, pointsLeft: points.left, curLeft: Object.fromEntries(Object.entries(currencies).map(([k, v]) => [k, v.left])) };
  return { tree, prog, level, points, currencies, states: Object.fromEntries(Object.keys(tree.nodes).map((id) => [id, nodeState(tree, prog, id, ctx)])) };
}

/** Learn the next rank (free nodes follow). → { ok, state?, reason? } */
export function tryLearn(tree, state, id) {
  const s = tryView(tree, state).states[id];
  if (!s?.canLearn) return { ok: false, reason: s?.reason ?? "missing" };
  const r = tree.nodes[id].ranks[state.prog.ranks[id] ?? 0];
  let prog = withRank(state.prog, id, [], { cost: r.cost, cur: r.cur ?? "" });
  for (let i = 0; i < 200; i++) { const free = capstonesReady(tree, prog)[0]; if (!free) break; prog = withRank(prog, free, [], { cost: 0, cur: "", free: true }); }
  return { ok: true, state: { ...state, prog } };
}

/** Take the last rank back. → { ok, state?, reason? } */
export function tryRefund(tree, state, id) {
  const r = canRefund(tree, state.prog, id);
  if (!r.ok) return r;
  let prog = state.prog;
  for (const c of r.capstones) while ((prog.ranks[c] ?? 0) > 0) prog = withoutRank(prog, c);
  return { ok: true, state: { ...state, prog: withoutRank(prog, id) } };
}
