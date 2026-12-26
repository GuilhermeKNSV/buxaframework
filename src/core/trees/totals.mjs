import { capstoneGroup } from "./tree.mjs";
import { levelPoints } from "./progress.mjs";

/**
 * Adding a skill tree up (board 134). Pure.
 * Everything the tree costs and gives, for the GM's balance strip; what a character's ranks give and what a plan would
 * add, for the player's window. A free node's first rank costs nothing.
 */
const keyOf = (w) => `${w.target.kind}:${w.target.key}:${w.target.field}:${w.mode === "percent" ? "percent" : "flat"}`;

function add(out, rewards) {
  for (const w of rewards) {
    if (w.kind === "stat") {
      const k = keyOf(w);
      const s = out.stats.get(k) ?? { target: w.target, mode: w.mode === "percent" ? "percent" : "flat", value: 0 };
      out.stats.set(k, { ...s, value: Math.round((s.value + w.value) * 100) / 100 });
    } else out.things[w.kind] = (out.things[w.kind] ?? 0) + (w.kind === "money" ? 0 : 1);
  }
}
const empty = () => ({ cost: {}, stats: new Map(), things: {} });
const list = (o) => ({ ...o, stats: [...o.stats.values()].filter((s) => s.value !== 0) });

/** The whole tree learned: → { cost: { "" | currencyId: n }, stats: [{ target, mode, value }], things: { kind: n } } */
export function treeTotals(tree) {
  const out = empty();
  for (const n of Object.values(tree.nodes)) {
    n.ranks.forEach((r, i) => {
      add(out, r.rewards);
      const free = i === 0 && capstoneGroup(tree, n.id);
      if (!free && r.cost) out.cost[r.cur || ""] = (out.cost[r.cur || ""] ?? 0) + r.cost;
    });
  }
  return list(out);
}

/** Points the levels alone have given by each of these levels. */
export const pointsByLevel = (tree, levels) => levels.map((level) => ({ level, points: tree.earn.max ? Math.min(tree.earn.max, levelPoints(tree, level)) : levelPoints(tree, level) }));

/** What the learned ranks give, and what the planned nodes' next rank would add. */
export function gainsOf(tree, prog, plan = []) {
  const now = empty();
  for (const [id, rank] of Object.entries(prog.ranks)) for (const r of tree.nodes[id]?.ranks.slice(0, rank) ?? []) add(now, r.rewards);
  const more = empty();
  for (const id of plan) { const r = tree.nodes[id]?.ranks[prog.ranks[id] ?? 0]; if (r) add(more, r.rewards); }
  return { now: list(now), more: list(more) };
}
