import { TREE_LIMITS, readLinkLook, defaultCur } from "./tree.mjs";
import { baseRarity, cleanRarity, rarityRank } from "../rarity.mjs";

/**
 * Tree editor operations (board 59, phase 3). Pure: each takes a tree draft and returns a new one (the editor keeps
 * the old ones for undo). newId() makes ids. Positions snap to `grid` when given.
 */
export const GRID = 22;
export const snap = (v, grid) => (grid ? Math.round(v / grid) * grid : Math.round(v));

export function newNode(id, x, y, o = {}) {
  return { id, x, y, size: o.size ?? "sm", shape: o.shape ?? "square", img: o.img ?? "", label: o.label ?? "", color: o.color ?? "", rarity: o.rarity ?? "common", start: o.start === true, lore: "", ranks: [{ cost: 1, rewards: [] }], needs: [], hidden: "no" };
}

export function addNode(tree, node) {
  if (Object.keys(tree.nodes).length >= TREE_LIMITS.nodes) return tree;
  // Owner 2026-12-12: a new node costs the point type the tree really gives (its own points, else its first type).
  const cur = defaultCur(tree);
  const priced = cur ? { ...node, ranks: (node.ranks ?? []).map((r) => (r.cur ? r : { ...r, cur })) } : node;
  return { ...tree, nodes: { ...tree.nodes, [node.id]: priced } };
}

/** Move nodes by dx/dy (from their positions in `from`, the tree when the drag began). */
export function moveNodes(tree, ids, dx, dy, grid = 0, from = tree) {
  const nodes = { ...tree.nodes };
  for (const id of ids) { const n = from.nodes[id]; if (n) nodes[id] = { ...nodes[id], x: snap(n.x + dx, grid), y: snap(n.y + dy, grid) }; }
  return { ...tree, nodes };
}

export function patchNode(tree, id, patch) {
  if (!tree.nodes[id]) return tree;
  return { ...tree, nodes: { ...tree.nodes, [id]: { ...tree.nodes[id], ...patch } } };
}

const linkOf = (a, b, mode) => (mode === "or" ? { a, b, both: false, or: true } : { a, b, both: mode === "both" });
const modeOf = (l) => (l.or ? "or" : l.both ? "both" : "to");

/**
 * Link a → b with the editor's link type: "to" (one way), "both" or "or" (exclusive, board 60). Linking a pair that
 * already has that type removes the line; another type changes it. Without a type, the old cycle: one way → both → none.
 */
export function connect(tree, a, b, mode = null) {
  if (a === b || !tree.nodes[a] || !tree.nodes[b]) return tree;
  const i = tree.links.findIndex((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a));
  if (mode) {
    if (i < 0) return tree.links.length >= TREE_LIMITS.links ? tree : { ...tree, links: [...tree.links, linkOf(a, b, mode)] };
    if (modeOf(tree.links[i]) === mode) return { ...tree, links: tree.links.filter((_, j) => j !== i) };
    return { ...tree, links: tree.links.map((x, j) => (j === i ? linkOf(a, b, mode) : x)) };
  }
  if (i < 0) return tree.links.length >= TREE_LIMITS.links ? tree : { ...tree, links: [...tree.links, { a, b, both: false }] };
  const l = tree.links[i];
  if (!l.both) return { ...tree, links: tree.links.map((x, j) => (j === i ? { ...x, both: true } : x)) };
  return { ...tree, links: tree.links.filter((_, j) => j !== i) };
}

export const disconnect = (tree, index) => ({ ...tree, links: tree.links.filter((_, j) => j !== index) });
/** Board 61 (line menu): give a line a type, or flip which way it leads. */
export const setLinkType = (tree, index, mode) => (tree.links[index] ? { ...tree, links: tree.links.map((l, j) => (j === index ? { ...readLinkLook(l), ...linkOf(l.a, l.b, mode) } : l)) } : tree);
/** Owner 2026-11-29: a line's look (colour, style, width); a value of null goes back to the tree's usual line. */
export function patchLink(tree, index, patch) {
  const l = tree.links[index];
  if (!l) return tree;
  const merged = { ...l, ...patch };
  for (const k of ["color", "style", "width"]) if (patch[k] === null) delete merged[k];
  const next = { a: l.a, b: l.b, both: l.both, ...(l.or ? { or: true } : {}), ...readLinkLook(merged) };
  return { ...tree, links: tree.links.map((x, j) => (j === index ? next : x)) };
}
/** Move one end of a line to another node (never onto itself, never a second line between the same two nodes). */
export function relink(tree, index, end, nodeId) {
  const l = tree.links[index];
  if (!l || !tree.nodes[nodeId] || !["a", "b"].includes(end)) return tree;
  const next = { ...l, [end]: nodeId };
  if (next.a === next.b) return tree;
  if (tree.links.some((x, j) => j !== index && ((x.a === next.a && x.b === next.b) || (x.a === next.b && x.b === next.a)))) return tree;
  return { ...tree, links: tree.links.map((x, j) => (j === index ? next : x)) };
}
export const flipLink = (tree, index) => (tree.links[index] ? { ...tree, links: tree.links.map((l, j) => (j === index ? { ...l, a: l.b, b: l.a } : l)) } : tree);
export const modeOfLink = (l) => modeOf(l);

/** Remove nodes and every line touching them. */
export function deleteNodes(tree, ids) {
  const gone = new Set(ids);
  const nodes = {};
  for (const [k, n] of Object.entries(tree.nodes)) if (!gone.has(k)) nodes[k] = n;
  return { ...tree, nodes, links: tree.links.filter((l) => !gone.has(l.a) && !gone.has(l.b)) };
}

/** Add new lines, dropping those whose ends were never made (the node limit) and those past the line limit. */
function withLinks(tree, links, ids) {
  const ok = links.filter((l) => tree.nodes[l.a] && tree.nodes[l.b]).slice(0, Math.max(0, TREE_LIMITS.links - tree.links.length));
  return { tree: { ...tree, links: [...tree.links, ...ok] }, ids: ids.filter((id) => tree.nodes[id]) };
}

/** Copy nodes (and the lines between them) with new ids, shifted. → { tree, ids } */
export function duplicate(tree, ids, newId, dx = 44, dy = 44) {
  const map = new Map(ids.filter((id) => tree.nodes[id]).map((id) => [id, newId()]));
  let next = tree;
  for (const [old, id] of map) next = addNode(next, { ...structuredClone(tree.nodes[old]), id, x: tree.nodes[old].x + dx, y: tree.nodes[old].y + dy, start: false });
  const links = tree.links.filter((l) => map.has(l.a) && map.has(l.b)).map((l) => ({ ...l, a: map.get(l.a), b: map.get(l.b) }));
  return withLinks(next, links, [...map.values()]);
}

/** A ring of n connected nodes around (cx, cy) (both ways, like big passive trees). → { tree, ids } */
export function ring(tree, n, cx, cy, radius, newId, o = {}) {
  const count = Math.max(3, Math.min(64, n));
  const ids = [];
  let next = tree;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 - Math.PI / 2;
    const id = newId();
    ids.push(id);
    next = addNode(next, newNode(id, Math.round(cx + Math.cos(a) * radius), Math.round(cy + Math.sin(a) * radius), o));
  }
  const links = ids.map((id, i) => ({ a: id, b: ids[(i + 1) % count], both: true }));
  return withLinks(next, links, ids);
}

/** A chain of n nodes from (x, y) going right (or down), each leading to the next. → { tree, ids } */
export function chain(tree, n, x, y, step, newId, { down = false, ...o } = {}) {
  const count = Math.max(2, Math.min(64, n));
  const ids = [];
  let next = tree;
  for (let i = 0; i < count; i++) {
    const id = newId();
    ids.push(id);
    next = addNode(next, newNode(id, down ? x : x + i * step, down ? y + i * step : y, o));
  }
  const links = ids.slice(1).map((id, i) => ({ a: ids[i], b: id, both: false }));
  return withLinks(next, links, ids);
}

export function addGroup(tree, group) {
  if (tree.groups.length >= TREE_LIMITS.groups) return tree;
  return { ...tree, groups: [...tree.groups, group] };
}
export const patchGroup = (tree, id, patch) => ({ ...tree, groups: tree.groups.map((g) => (g.id === id ? { ...g, ...patch } : g)) });
export const deleteGroup = (tree, id) => ({ ...tree, groups: tree.groups.filter((g) => g.id !== id) });

/** Nodes inside a world rectangle (box select). */
export function nodesIn(tree, x0, y0, x1, y1) {
  const [ax, bx] = x0 < x1 ? [x0, x1] : [x1, x0];
  const [ay, by] = y0 < y1 ? [y0, y1] : [y1, y0];
  return Object.values(tree.nodes).filter((n) => n.x >= ax && n.x <= bx && n.y >= ay && n.y <= by).map((n) => n.id);
}

/** The line closest to a world point (within `tol`), for right-click remove. → index | -1 */
export function linkAt(tree, x, y, tol) {
  let best = -1;
  let bd = tol;
  tree.links.forEach((l, i) => {
    const a = tree.nodes[l.a];
    const b = tree.nodes[l.b];
    if (!a || !b) return;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / len2));
    const d = Math.hypot(a.x + t * dx - x, a.y + t * dy - y);
    if (d < bd) { bd = d; best = i; }
  });
  return best;
}

// --- ranks, rewards, needs (inspector) ----------------------------------------------------------------------------
export function setRanks(tree, id, count) {
  const n = tree.nodes[id];
  if (!n) return tree;
  const k = Math.max(1, Math.min(TREE_LIMITS.ranks, count));
  const ranks = n.ranks.slice(0, k);
  while (ranks.length < k) {
    const cur = ranks.at(-1)?.cur || defaultCur(tree);
    ranks.push({ cost: ranks.at(-1)?.cost ?? 1, ...(cur ? { cur } : {}), rewards: [] });
  }
  return patchNode(tree, id, { ranks });
}
export function patchRank(tree, id, r, patch) {
  const n = tree.nodes[id];
  if (!n?.ranks[r]) return tree;
  return patchNode(tree, id, { ranks: n.ranks.map((x, i) => (i === r ? { ...x, ...patch } : x)) });
}
export function addReward(tree, id, r, reward) {
  const n = tree.nodes[id];
  if (!n?.ranks[r] || n.ranks[r].rewards.length >= TREE_LIMITS.rewards) return tree;
  return patchRank(tree, id, r, { rewards: [...n.ranks[r].rewards, reward] });
}
export const patchReward = (tree, id, r, i, patch) => { const n = tree.nodes[id]; return n?.ranks[r]?.rewards[i] ? patchRank(tree, id, r, { rewards: n.ranks[r].rewards.map((x, j) => (j === i ? { ...x, ...patch } : x)) }) : tree; };
export const removeReward = (tree, id, r, i) => { const n = tree.nodes[id]; return n?.ranks[r] ? patchRank(tree, id, r, { rewards: n.ranks[r].rewards.filter((_, j) => j !== i) }) : tree; };
/** One more rank, a copy of the last (board 117 A: "+ Rank copies the last"). */
export function addRankCopy(tree, id) {
  const n = tree.nodes[id];
  if (!n || n.ranks.length >= TREE_LIMITS.ranks) return tree;
  return patchNode(tree, id, { ranks: [...n.ranks, structuredClone(n.ranks.at(-1))] });
}
/** One rank taken out (a node keeps at least one). */
export const removeRank = (tree, id, r) => { const n = tree.nodes[id]; return n?.ranks[r] && n.ranks.length > 1 ? patchNode(tree, id, { ranks: n.ranks.filter((_, i) => i !== r) }) : tree; };
/** The same rewards on every rank (e.g. "+1% HP" for each of 5 ranks). */
export const copyRewardsToAll = (tree, id, r) => { const n = tree.nodes[id]; return n?.ranks[r] ? patchNode(tree, id, { ranks: n.ranks.map((x) => ({ ...x, rewards: structuredClone(n.ranks[r].rewards) })) }) : tree; };
/**
 * "Each rank after" (board 134): ranks 2 and up made again from rank 1. Each costs `cost` more than the one before and
 * gives only what the node's `grow` says (the ranks of a node add up): the skill or item of rank 1 is not given twice.
 */
export function grown(tree, id, count = null) {
  const n = tree.nodes[id];
  if (!n) return tree;
  const total = Math.max(1, Math.min(TREE_LIMITS.ranks, count ?? n.ranks.length));
  if (!n.grow) return total === n.ranks.length ? tree : setRanks(tree, id, total);
  const first = n.ranks[0];
  const rewards = first.rewards.flatMap((w, i) => {
    const by = n.grow.by[i];
    return !by ? [] : w.kind === "stat" ? [{ ...w, value: by }] : w.kind === "money" && by > 0 ? [{ ...w, amount: Math.round(by) }] : [];
  });
  const ranks = [first, ...Array.from({ length: total - 1 }, (_, k) => ({ ...first, cost: Math.max(0, Math.min(TREE_LIMITS.cost, first.cost + (k + 1) * n.grow.cost)), rewards: structuredClone(rewards) }))];
  return patchNode(tree, id, { ranks });
}
/** What "each rank after" starts as: the same amounts and the same cost as rank 1. */
export const growOf = (node) => ({ cost: 0, by: Object.fromEntries(node.ranks[0].rewards.flatMap((w, i) => (w.kind === "stat" ? [[i, w.value || 1]] : w.kind === "money" ? [[i, w.amount]] : []))) });
/** A reward of rank 1 taken out moves the later ones up: their growth moves with them. */
export const dropGrow = (grow, i) => (grow ? { ...grow, by: Object.fromEntries(Object.entries(grow.by).filter(([k]) => Number(k) !== i).map(([k, v]) => [Number(k) > i ? Number(k) - 1 : k, v])) } : undefined);
export function addNeed(tree, id, need) {
  const n = tree.nodes[id];
  if (!n || n.needs.length >= TREE_LIMITS.needs) return tree;
  return patchNode(tree, id, { needs: [...n.needs, need] });
}
export const patchNeed = (tree, id, i, patch) => { const n = tree.nodes[id]; return n?.needs[i] ? patchNode(tree, id, { needs: n.needs.map((x, j) => (j === i ? { ...x, ...patch } : x)) }) : tree; };
export const removeNeed = (tree, id, i) => { const n = tree.nodes[id]; return n ? patchNode(tree, id, { needs: n.needs.filter((_, j) => j !== i) }) : tree; };

// --- things dragged in (board 62) ----------------------------------------------------------------------------------
/** The reward a dragged thing gives: Buxa skills (and passives, branches) are learned, effects gained, the rest given. */
export const rewardKindOf = (itemKind) => (["magic", "passive", "branch", "form"].includes(itemKind) ? "skill" : itemKind === "effect" ? "effect" : "item");

/**
 * A finished node from a thing (an item, skill or effect): its picture, name and rarity, big from Legendary up, one
 * rank for 1 point that gives the thing. thing = { uuid, name, img, rarity, kind }
 */
export function nodeFromThing(id, x, y, thing) {
  const rarity = cleanRarity(thing.rarity, "common");
  const big = rarityRank(rarity) >= rarityRank("legendary") && baseRarity(rarity) !== "special";
  const node = newNode(id, x, y, { size: big ? "lg" : "sm", img: thing.img ?? "", label: String(thing.name ?? "").slice(0, TREE_LIMITS.name), rarity });
  return { ...node, ranks: [{ cost: 1, rewards: [{ kind: rewardKindOf(thing.kind), uuid: thing.uuid }] }] };
}

/** One more reward on a node's rank: the dragged thing. */
/**
 * A ready node from a stat target (owner 2026-12-12, the Library's Node tab): named after the stat, one rank for 1 point
 * that gives +value of it. target = "kind:key:field" (as the editor's stat targets write it).
 */
export function nodeFromStat(id, x, y, { target, name = "", value = 1 }) {
  const node = newNode(id, x, y, { label: String(name).slice(0, TREE_LIMITS.name) });
  return { ...node, ranks: [{ cost: 1, rewards: [statReward(target, value)] }] };
}
export const statReward = (target, value = 1) => { const [kind, key, field] = String(target ?? "").split(":"); return { kind: "stat", target: { kind, key, field }, mode: "flat", value }; };

export const addThing = (tree, id, rank, thing) => addReward(tree, id, Math.max(0, Math.min(rank, (tree.nodes[id]?.ranks.length ?? 1) - 1)), { kind: rewardKindOf(thing.kind), uuid: thing.uuid });

/**
 * Where a new group goes: around the given nodes (owner 2026-11-21: a group's name sits centred over its nodes),
 * with room for big nodes and the name; with no nodes, a 320 square centred on (cx, cy).
 */
export function groupBox(tree, ids, cx, cy, pad = 60) {
  const nodes = ids.map((id) => tree.nodes[id]).filter(Boolean);
  if (!nodes.length) return { x: cx - 160, y: cy - 160, w: 320, h: 320 };
  const xs = nodes.map((n) => n.x);
  const ys = nodes.map((n) => n.y);
  const [ax, bx, ay, by] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const w = Math.max(160, bx - ax + 2 * pad);
  const h = Math.max(140, by - ay + 2 * pad);
  return { x: (ax + bx) / 2 - w / 2, y: (ay + by) / 2 - h / 2, w, h };
}

/**
 * What the editor's Save writes: the edited tree, but who has it and how progress is kept stay as stored now
 * (the editor never edits them; the tree settings and the Party Sheet may have changed them while it was open).
 */
export function savedOver(clean, cur) {
  return cur ? { ...clean, assigned: cur.assigned, progress: cur.progress } : clean;
}
