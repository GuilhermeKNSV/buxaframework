import { isPlainObject } from "../deep.mjs";
import { graphOf, groupNodes, capstoneGroup } from "./tree.mjs";
import { foggedNodes } from "./fog.mjs";
import { capstoneNeed, groupBlock, ruledGroups } from "./groups.mjs";

/**
 * Progress in a skill tree (board 59). Pure.
 * progress = { schemaVersion, gm: points the GM gave, item: points from items, ranks: { nodeId: n },
 *              cur: { currencyId: { gm, item } } (board 60 B: point types),
 *              builds: [{ name, nodes: [nodeId, one per learned rank, in order] }] (up to 3), active: index | -1 (board 60 C),
 *              log: [{ t, k, a?, node?, rank?, n?, cur?, name? }] (the last 60 events, board 60 D: history),
 *              votes: { nodeId: [actorId] } (shared trees: who suggests a node, board 60 D),
 *              ledger: [{ node, rank, did: [record], cost, cur }] }  (did: what a rank's rewards changed, for an exact refund)
 * Individual trees keep it per character (actor flag `trees.by[treeId]`); shared trees keep one on the tree.
 */
export const PROGRESS_VERSION = 1;
export const BUILDS_MAX = 3;
export const LOG_MAX = 60;
export const LOG_KINDS = Object.freeze(["learn", "capstone", "refund", "give", "item", "reset", "swap", "gmrank", "gmtake", "table"]);

/** One more history line (the oldest goes past LOG_MAX). */
export const withLog = (prog, entry) => ({ ...prog, log: [...(prog.log ?? []), entry].slice(-LOG_MAX) });

/** What a build saves: every rank bought, in the order it was learned (free capstones come back on their own). */
export const buildNodes = (prog) => prog.ledger.filter((e) => !e.free).map((e) => e.node);

export function emptyProgress() {
  return { schemaVersion: PROGRESS_VERSION, gm: 0, item: 0, ranks: {}, cur: {}, builds: [], active: -1, log: [], votes: {}, ledger: [] };
}

export function readProgress(p) {
  if (!isPlainObject(p) || p.schemaVersion !== PROGRESS_VERSION) return emptyProgress();
  const ranks = {};
  for (const [k, v] of Object.entries(isPlainObject(p.ranks) ? p.ranks : {})) if (Number.isInteger(v) && v > 0 && v <= 20) ranks[k] = v;
  const cur = {};
  const n = (v, min) => (Number.isInteger(v) && v >= min ? Math.min(9999, v) : 0);
  for (const [k, v] of Object.entries(isPlainObject(p.cur) ? p.cur : {}).slice(0, 12)) if (isPlainObject(v)) cur[k] = { gm: n(v.gm, -9999), item: n(v.item, 0) };
  const builds = (Array.isArray(p.builds) ? p.builds : []).filter(isPlainObject).slice(0, BUILDS_MAX).map((b) => ({
    name: typeof b.name === "string" && b.name.trim() ? b.name.slice(0, 40) : "Build",
    nodes: (Array.isArray(b.nodes) ? b.nodes : []).filter((x) => typeof x === "string" && x.length <= 32).slice(0, 2000)
  }));
  return {
    schemaVersion: PROGRESS_VERSION,
    gm: Number.isInteger(p.gm) ? Math.max(-9999, Math.min(9999, p.gm)) : 0,
    item: Number.isInteger(p.item) && p.item >= 0 ? Math.min(9999, p.item) : 0,
    ranks, cur, builds,
    active: Number.isInteger(p.active) && p.active >= 0 && p.active < builds.length ? p.active : -1,
    log: (Array.isArray(p.log) ? p.log : []).filter((e) => isPlainObject(e) && Number.isFinite(e.t) && LOG_KINDS.includes(e.k)).slice(-LOG_MAX),
    votes: Object.fromEntries(Object.entries(isPlainObject(p.votes) ? p.votes : {}).slice(0, 500).map(([k, v]) => [k, (Array.isArray(v) ? v : []).filter((x) => typeof x === "string").slice(0, 50)]).filter(([, v]) => v.length)),
    ledger: Array.isArray(p.ledger) ? p.ledger.filter((e) => isPlainObject(e) && typeof e.node === "string" && Number.isInteger(e.rank)) : []
  };
}

/** Points from levels: `points` every `every` levels (level 5 with every 5 → 1). */
export const levelPoints = (tree, level) => (tree.earn.levels.on && Number.isInteger(level) && level > 0 ? Math.floor(level / tree.earn.levels.every) * tree.earn.levels.points : 0);

/**
 * Points spent: what each learned rank cost when it was learned (kept in the ledger), so a later change of a node's
 * cost, or a node removed by the GM, never gives or takes points silently. Ranks with no ledger cost use today's.
 */
export function spentPoints(tree, prog, cur = "", only = null) {
  // Each learned rank counts once: its ledger entry's cost, else today's (a stale or doubled entry counts nothing).
  const paid = new Map();
  for (const e of prog.ledger) if (Number.isInteger(e.cost)) paid.set(`${e.node} ${e.rank}`, e);
  let total = 0;
  for (const [id, n] of Object.entries(prog.ranks)) {
    if (only && !only.has(id)) continue;
    const node = Object.hasOwn(tree.nodes, id) ? tree.nodes[id] : null;
    for (let r = 1; r <= n; r++) {
      const e = paid.get(`${id} ${r}`);
      if (e) { if ((e.cur ?? "") === cur) total += e.cost; } else if (node && r <= node.ranks.length && (node.ranks[r - 1].cur ?? "") === cur) total += node.ranks[r - 1].cost;
    }
  }
  return total;
}

/** Points of each currency of the tree (board 60 B). → { [id]: { earned, spent, left } } */
export function currencyPoints(tree, prog, level) {
  const out = {};
  for (const c of tree.currencies ?? []) {
    const fromLevels = c.levels.on && Number.isInteger(level) && level > 0 ? Math.floor(level / c.levels.every) * c.levels.points : 0;
    const mine = prog.cur?.[c.id] ?? { gm: 0, item: 0 };
    const earned = fromLevels + (c.gm ? mine.gm : 0) + mine.item;
    const spent = spentPoints(tree, prog, c.id);
    out[c.id] = { earned, spent, left: earned - spent };
  }
  return out;
}

/** Points (of every kind) spent in the whole tree or in one group: what a "points spent" need counts. */
export function spentIn(tree, prog, groupId = "") {
  const g = groupId ? tree.groups.find((x) => x.id === groupId) : null;
  if (groupId && !g) return 0;
  const only = g ? new Set(groupNodes(tree, g)) : null;
  return [""].concat((tree.currencies ?? []).map((c) => c.id)).reduce((n, c) => n + spentPoints(tree, prog, c, only), 0);
}

/** Points spent in the tree outside one group: what opens a closed group (board 134). */
export const spentOutside = (tree, prog, group) => spentIn(tree, prog) - spentIn(tree, prog, group.id);

/** How many of a group's nodes are learned, and how many its free node asks for. */
function capstoneCount(tree, prog, g) {
  const members = groupNodes(tree, g).filter((id) => id !== g.capstone && !capstoneGroup(tree, id));
  return { have: members.filter((id) => (prog.ranks[id] ?? 0) > 0).length, need: capstoneNeed(g, members.length), count: members.length };
}

/** Capstones whose group is complete and that are not learned yet (the service learns them for free). */
export function capstonesReady(tree, prog) {
  return tree.groups.filter((g) => g.capstone && tree.nodes[g.capstone] && !(prog.ranks[g.capstone] > 0)).filter((g) => {
    const c = capstoneCount(tree, prog, g);
    return c.count > 0 && c.have >= c.need;
  }).map((g) => g.capstone);
}

/** What the levels, finished quests and items give, up to the tree's limit (board 134); the GM's gifts come on top. */
export function earnedPoints(tree, prog, level, quests = 0) {
  const own = levelPoints(tree, level) + (tree.earn.quests?.on ? quests * tree.earn.quests.points : 0) + prog.item;
  return tree.earn.max > 0 ? Math.min(tree.earn.max, own) : own;
}

/** Points earned and left. quests: how many of the tree's quests are done. level: the character's level (shared trees: the lowest level among the assigned). */
export function pointsOf(tree, prog, level, quests = 0) {
  const earned = earnedPoints(tree, prog, level, quests) + (tree.earn.gm ? prog.gm : 0);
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
 * Do the node's needs hold? ctx: { level, hasItem(uuid), learnedTree(treeId), attr(key) → score, hasClass(id),
 * nodeRank(treeId, nodeId) → rank } · tree / prog: for "node" needs in this tree and "points spent". → [{ need, ok }]
 */
export function needsOf(node, ctx, tree = null, prog = null) {
  const check = (need) => {
    switch (need.kind) {
      case "level": return (ctx.level ?? 0) >= need.min;
      case "item": return ctx.hasItem?.(need.uuid) === true;
      case "attribute": return (ctx.attr?.(need.key) ?? 0) >= need.min;
      case "class": return need.names.some((c) => ctx.hasClass?.(c) === true);
      case "node": return need.treeId ? (ctx.nodeRank?.(need.treeId, need.nodeId) ?? 0) > 0 : (prog?.ranks[need.nodeId] ?? 0) > 0;
      case "spent": return tree && prog ? spentIn(tree, prog, need.groupId) >= need.min : false;
      case "dna": return ctx.hasDna?.(need.uuid, need.how) === true;
      case "quest": return ctx.questDone?.(need.uuid) === true;
      default: return ctx.learnedTree?.(need.treeId) === true;
    }
  };
  return node.needs.map((need) => ({ need, ok: check(need) }));
}

/**
 * How a node shows and whether its next rank can be learned.
 * → { state: "learned" | "maxed" | "can" | "locked" | "hidden", rank, max, next: { cost } | null, reason, needs }
 * reason: "max" | "path" | "needs" | "points" | "excluded" | "capstone" | "group-level" | "group-spent" | "group-max" | null
 * (a group reason comes with `group` and `groupN`: which group, and its number)
 * ctx.pointsLeft: the tree's points; ctx.curLeft: { currencyId: left } (a rank priced in a currency checks that).
 */
export function nodeState(tree, prog, id, ctx) {
  const node = tree.nodes[id];
  const rank = prog.ranks[id] ?? 0;
  const max = node.ranks.length;
  const needs = needsOf(node, ctx, tree, prog);
  const needsOk = needs.every((n) => n.ok);
  // A learned node is on its path (a free capstone or a rank the GM gave has no line in: its next rank can still be bought).
  const path = rank > 0 || onPath(tree, prog, id);
  // Board 60: an exclusive choice already made on the other end of an "or" link.
  const chosen = rank === 0 ? (graphOf(tree).excl.get(id) ?? []).find((o) => (prog.ranks[o] ?? 0) > 0) ?? null : null;
  if (chosen) return { state: "locked", rank, max, next: { cost: node.ranks[0].cost }, reason: "excluded", excludedBy: chosen, needs };
  // Board 91: further than the tree (or a node before it) lets players see: a "?".
  if (rank === 0 && foggedNodes(tree, prog).has(id)) return { state: "hidden", rank, max, next: null, reason: "fog", needs, show: true };
  if (rank === 0 && node.hidden !== "no" && !(needsOk && path)) return { state: "hidden", rank, max, next: null, reason: "needs", needs, show: node.hidden === "shape" };
  if (rank >= max) return { state: "maxed", rank, max, next: null, reason: "max", needs };
  const next = { cost: node.ranks[rank].cost, cur: node.ranks[rank].cur ?? "" };
  // A capstone is never bought: it comes free once its group is complete (board 60 B).
  const cap = rank === 0 ? capstoneGroup(tree, id) : null;
  if (cap) return { state: "locked", rank, max, next: { cost: 0, cur: "" }, reason: "capstone", capstoneOf: cap.id, needs };
  // Board 134: a closed or full group.
  const shut = rank === 0 ? groupBlock(tree, prog, id, { level: ctx.level, spentOutside: (g) => spentOutside(tree, prog, g) }) : null;
  if (shut) return { state: "locked", rank, max, next, reason: shut.reason, group: shut.group.id, groupN: shut.n, needs };
  const left = next.cur ? ctx.curLeft?.[next.cur] ?? 0 : ctx.pointsLeft ?? Infinity;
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
  if (!Number.isInteger(rank) || rank === 0) return { ok: false, reason: "none" };
  if (rank === 1 && capstoneGroup(tree, id)) return { ok: false, reason: "capstone" };
  const entry = lastEntry(prog, id, rank);
  // What the refund takes: this rank, and (its last rank) the capstones of the groups it leaves incomplete.
  const lost = rank === 1 ? capstonesLost(tree, prog, id) : [];
  let after = withoutRank(prog, id);
  for (const c of lost) while ((after.ranks[c] ?? 0) > 0) after = withoutRank(after, c);
  const gone = (k) => !((after.ranks[k] ?? 0) > 0);
  // A learned node still on a path must stay on one (or-links are no path; nodes the GM gave are roots).
  if (rank === 1) {
    const before = reachable(tree, prog);
    const now = reachable(tree, after);
    for (const k of before) if (!gone(k) && !now.has(k)) return { ok: false, reason: "needed" };
  }
  // A learned node whose needs hold must keep them: a "node" need in this tree, a "points spent" need.
  const spent = new Map();
  const spentOf = (p, g) => { const key = `${p === prog ? 0 : 1}:${g}`; if (!spent.has(key)) spent.set(key, spentIn(tree, p, g)); return spent.get(key); };
  for (const k of Object.keys(after.ranks)) {
    const node = Object.hasOwn(tree.nodes, k) ? tree.nodes[k] : null;
    for (const need of node?.needs ?? []) {
      if (need.kind === "node" && !need.treeId && need.nodeId !== k && gone(need.nodeId) && (prog.ranks[need.nodeId] ?? 0) > 0) return { ok: false, reason: "needed" };
      if (need.kind === "spent" && spentOf(prog, need.groupId) >= need.min && spentOf(after, need.groupId) < need.min) return { ok: false, reason: "needed" };
    }
  }
  // A group opened by points spent in the rest of the tree must stay open while it has learned nodes (board 134).
  for (const { group, ids } of ruledGroups(tree).list) {
    if (group.openSpent && ids.some((k) => !gone(k)) && spentOutside(tree, prog, group) >= group.openSpent && spentOutside(tree, after, group) < group.openSpent) return { ok: false, reason: "needed" };
  }
  return { ok: true, entry, capstones: lost };
}

/** Does the group fall under what its free node asks for once this node is gone? */
function capstoneBreaks(tree, prog, g, id) {
  const c = capstoneCount(tree, prog, g);
  return c.have - ((prog.ranks[id] ?? 0) > 0 ? 1 : 0) < c.need;
}

/** The learned capstones taken back when the last rank of a node goes (it leaves their group incomplete). */
export function capstonesLost(tree, prog, id) {
  if (capstoneGroup(tree, id)) return [];
  return [...new Set(tree.groups.filter((g) => g.capstone && g.capstone !== id && (prog.ranks[g.capstone] ?? 0) > 0 && groupNodes(tree, g).includes(id) && capstoneBreaks(tree, prog, g, id)).map((g) => g.capstone))];
}

/** The learned nodes a path reaches: from start nodes, capstones and nodes given for free (by the GM). */
function reachable(tree, prog) {
  const learned = new Set(Object.keys(prog.ranks).filter((k) => prog.ranks[k] > 0 && Object.hasOwn(tree.nodes, k)));
  const freeFirst = new Set(prog.ledger.filter((e) => e.rank === 1 && e.free === true).map((e) => e.node));
  const { out } = graphOf(tree);
  const queue = [...learned].filter((k) => tree.nodes[k].start || capstoneGroup(tree, k) || freeFirst.has(k));
  const reached = new Set(queue);
  while (queue.length) {
    const k = queue.shift();
    for (const n of out.get(k) ?? []) if (learned.has(n) && !reached.has(n)) { reached.add(n); queue.push(n); }
  }
  return reached;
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
  // A capstone is never bought (it comes with its group); an "or" choice already made locks the other end.
  const capstone = (id) => !learned(id) && Boolean(capstoneGroup(tree, id));
  if (blocked(target) || capstone(target)) return null;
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
    // The nodes already on this way to the target: the path may hold only one end of each "or" line.
    const chain = new Set();
    for (let x = id; x; x = next.get(x)) chain.add(x);
    for (const p of from) {
      if (learned(p) || blocked(p) || capstone(p) || !tree.nodes[p]) continue;
      if ((excl.get(p) ?? []).some((o) => chain.has(o))) continue;
      const nd = d + cost(p);
      if (nd < (dist.get(p) ?? Infinity)) { dist.set(p, nd); next.set(p, id); open.push(p); }
    }
  }
  if (!best) return null;
  const ids = [];
  for (let id = best.id; id; id = next.get(id)) ids.push(id);
  return { ids, cost: best.d };
}

/** What a plan's next ranks cost: { need: { "" | currencyId: n }, total }. The same node twice counts its next ranks. */
export function planCost(tree, prog, plan) {
  const need = {};
  const at = {};
  for (const id of plan) {
    const rank = at[id] ?? prog.ranks[id] ?? 0;
    const r = tree.nodes[id]?.ranks[rank];
    at[id] = rank + 1;
    if (r) need[r.cur || ""] = (need[r.cur || ""] ?? 0) + r.cost;
  }
  return { need, total: Object.values(need).reduce((n, x) => n + x, 0) };
}
