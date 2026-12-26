import { isPlainObject, deepClone } from "../deep.mjs";
import { defaultTree, readTree, SIZE_PX, TREE_VERSION } from "../trees/tree.mjs";
import { newNode, grown, growOf } from "../trees/edit.mjs";
import { readQuest } from "../journal/quest.mjs";
import { targetOf } from "../gives/catalog.mjs";
import { fillRows } from "./complete.mjs";

/**
 * Skill trees and quests from short rules (AI Bridge, owner 2026-12-24). Pure.
 * A tree may list its nodes, give a node one rank as { cost, rewards }, write links as ["a", "b"] and leave the
 * places out: nodes without x and y are laid out in rows, each row one step further from the start. A group may name
 * its nodes ({ nodes: ["a", "b"] }) instead of its frame: they are laid out together and the frame goes around them.
 * "ranks": 5 with "grow" makes ranks 2 to 5 from the first one.
 */
const STEP = { x: 110, y: 110 };
const GAP = 80; // between two groups
const rows = (v) => (Array.isArray(v) ? v : []);

const reward = (r) => (isPlainObject(r) && typeof r.target === "string" ? { mode: "flat", ...r, target: targetOf(r.target) ?? r.target } : r);
function node(id, n) {
  const { cost, rewards, grow, ...rest } = n;
  const ranks = rows(n.ranks).length ? n.ranks : [{ cost: cost ?? 1, rewards: rows(rewards) }];
  const made = { ...newNode(id, 0, 0), ...rest, id, ranks: ranks.map((r) => ({ cost: 1, ...r, rewards: rows(r?.rewards).map(reward) })) };
  if (!isPlainObject(grow)) return made;
  const whole = { ...made, grow: { ...growOf(made), ...grow } };
  return Number.isInteger(n.ranks) ? { ...whole, ranks: grown({ nodes: { [id]: whole } }, id, n.ranks).nodes[id].ranks } : whole;
}
const link = (l) => {
  if (Array.isArray(l)) return { a: l[0], b: l[1], both: false };
  if (typeof l === "string") { const [a, b] = l.split(/\s*(?:->|>|→)\s*/); return { a, b, both: false }; }
  return l;
};

/** Gives a place to every node that has none. blocks: [[id]] nodes that belong together, each a column block of its own. */
export function layOut(nodes, links, had = () => false, blocks = []) {
  const list = Object.values(nodes);
  const loose = list.filter((n) => !had(n.id));
  if (!loose.length) return nodes;
  const next = new Map(list.map((n) => [n.id, []]));
  const into = new Set();
  for (const l of links) { next.get(l?.a)?.push(l.b); if (l?.both) next.get(l?.b)?.push(l.a); into.add(l?.b); }
  const depth = new Map();
  let row = list.filter((n) => n.start);
  if (!row.length) row = list.filter((n) => !into.has(n.id));
  if (!row.length) row = list.slice(0, 1);
  for (let d = 0; row.length; d++) {
    for (const n of row) depth.set(n.id, d);
    row = [...new Set(row.flatMap((n) => next.get(n.id) ?? []))].filter((id) => nodes[id] && !depth.has(id)).map((id) => nodes[id]);
  }
  const last = Math.max(0, ...depth.values());
  const byRow = Map.groupBy(loose, (n) => depth.get(n.id) ?? last + 1);
  // Beside the nodes that already have a place, never on top of them.
  const kept = list.filter((n) => had(n.id));
  const top = kept.length ? Math.max(...kept.map((n) => n.y)) + STEP.y : 0;
  const first = Math.min(...byRow.keys());
  const out = { ...nodes };
  const put = (row, d, mid) => row.forEach((n, i) => { out[n.id] = { ...n, x: Math.round(mid + (i - (row.length - 1) / 2) * STEP.x), y: top + (d - first) * STEP.y }; });
  const blockOf = new Map(blocks.flatMap((ids, i) => ids.map((id) => [id, i])));
  if (!loose.some((n) => blockOf.has(n.id))) { for (const [d, group] of byRow) put(group, d, 0); return out; }
  // Nodes of no group: above every group in the middle, or in a block of their own beside them.
  const start = Math.min(...loose.filter((n) => blockOf.has(n.id)).map((n) => depth.get(n.id) ?? last + 1));
  const at = (n, d) => blockOf.get(n.id) ?? (d < start ? -1 : blocks.length);
  const widest = (b) => Math.max(0, ...[...byRow].map(([d, row]) => row.filter((n) => at(n, d) === b).length));
  const shown = [...blocks.keys(), blocks.length].filter((b) => widest(b));
  const all = shown.reduce((w, b) => w + widest(b) * STEP.x, 0) + (shown.length - 1) * GAP;
  let x = -all / 2;
  const mid = new Map([[-1, 0]]);
  for (const b of shown) { const w = widest(b) * STEP.x; mid.set(b, x + w / 2); x += w + GAP; }
  for (const [d, row] of byRow) for (const [b, m] of mid) put(row.filter((n) => at(n, d) === b), d, m);
  return out;
}

/** A group's frame around its nodes, with room for its name. */
function frame(ids, nodes) {
  const list = ids.map((id) => nodes[id]).filter(Boolean);
  const half = (n) => (SIZE_PX[n.size] ?? SIZE_PX.sm) / 2;
  const [x, y] = [Math.min(...list.map((n) => n.x - half(n))) - 32, Math.min(...list.map((n) => n.y - half(n))) - 40];
  return { x, y, w: Math.max(...list.map((n) => n.x + half(n))) + 32 - x, h: Math.max(...list.map((n) => n.y + half(n))) + 40 - y };
}

/** A way to earn that is written down is meant to be on. */
const ways = (def, given) => ({ ...def, ...(isPlainObject(given) ? { on: true, ...given } : {}) });

/** → { value: a whole tree, errors: [text] } */
export function completeTree(given) {
  const g = isPlainObject(given) ? deepClone(given) : {};
  const errors = [];
  const d = defaultTree(g.name);
  const list = Array.isArray(g.nodes) ? fillRows(g.nodes, "n") : Object.entries(isPlainObject(g.nodes) ? g.nodes : {}).map(([id, n]) => ({ ...n, id }));
  const placed = new Set(list.filter((n) => Number.isFinite(n?.x) && Number.isFinite(n?.y)).map((n) => n.id));
  const links = rows(g.links).map(link);
  let nodes = {};
  for (const n of list) if (isPlainObject(n)) { if (nodes[n.id]) errors.push(`nodes.${n.id}: used twice`); nodes[n.id] = node(n.id, n); }
  const groups = fillRows(rows(g.groups), "g").map((x) => (Array.isArray(x.nodes) ? { ...x, nodes: [...new Set([...x.nodes, ...(x.capstone ? [x.capstone] : [])])] } : x));
  groups.forEach((x, i) => {
    for (const id of x.nodes ?? []) if (!nodes[id]) errors.push(`groups.${i}.nodes: no node "${id}"`);
    if (x.capstone && !nodes[x.capstone]) errors.push(`groups.${i}.capstone: no node "${x.capstone}"`);
    if (!x.nodes?.length && !(x.w > 0 && x.h > 0)) errors.push(`groups.${i}: list its nodes`);
  });
  nodes = layOut(nodes, links, (id) => placed.has(id), groups.filter((x) => x.nodes).map((x) => x.nodes));
  const e = isPlainObject(g.earn) ? g.earn : {};
  const raw = { ...d, ...g, schemaVersion: TREE_VERSION, nodes, links, groups: groups.map(({ nodes: ids, ...x }) => (ids?.some((id) => nodes[id]) ? { ...x, ...frame(ids, nodes) } : x)), texts: fillRows(rows(g.texts), "t"), currencies: fillRows(rows(g.currencies), "c"),
    earn: { ...d.earn, ...e, levels: { ...d.earn.levels, ...(e.levels ?? {}) }, item: ways(d.earn.item, e.item), quests: ways(d.earn.quests, e.quests) }, builds: { ...d.builds, ...(g.builds ?? {}) } };
  const value = readTree(raw);
  if (isPlainObject(g.refundCost) && (g.refundCost.kind ?? "none") !== value.refundCost.kind) errors.push(g.refundCost.kind === "money" ? "refundCost.cur: which currency" : g.refundCost.kind === "item" ? "refundCost.uuid: which item" : "refundCost.kind: none, money or item");
  if (!list.length) errors.push("nodes: a tree needs at least one");
  else if (!Object.values(value.nodes).some((n) => n.start) && links.length && links.every((l) => links.some((m) => m?.b === l?.a))) errors.push("nodes: mark the first node with \"start\": true");
  for (const [id, n] of Object.entries(nodes)) {
    const kept = value.nodes[id];
    if (!kept) { errors.push(`nodes.${id}: the id is letters, digits, - and _ (up to 32)`); continue; }
    n.ranks.forEach((r, i) => { if (r.rewards.length !== (kept.ranks[i]?.rewards.length ?? 0)) errors.push(`nodes.${id}.ranks.${i}.rewards: a reward is incomplete`); });
    if (rows(n.needs).length !== kept.needs.length) errors.push(`nodes.${id}.needs: a need is incomplete`);
  }
  const curs = new Set(value.currencies.map((c) => c.id));
  for (const [id, n] of Object.entries(nodes)) for (const x of n.ranks) if (x.cur && !curs.has(x.cur)) errors.push(`nodes.${id}: no point type "${x.cur}" in currencies`);
  links.forEach((l, i) => { for (const end of [l?.a, l?.b]) if (!nodes[end]) errors.push(`links.${i}: no node "${end}"`); });
  return { value, errors };
}

/** → { value: a whole quest, errors } */
export function completeQuest(given) {
  const g = isPlainObject(given) ? deepClone(given) : {};
  const clean = (list, p) => fillRows(rows(list).map((r) => (typeof r === "string" ? { text: r } : r)), p);
  // Quests are plain text: an AI often writes HTML.
  const text = typeof g.text === "string" ? g.text.replace(/<\/(p|h\d|li)>|<br\s*\/?>/gi, "\n").replace(/<[a-z/][^>]*>/gi, "").trim() : g.text;
  const raw = { ...g, text, objectives: clean(g.objectives, "o").map((o) => (o.need > 1 && !o.kind ? { ...o, kind: "counter" } : o)), rewards: clean(g.rewards, "r") };
  const value = readQuest(raw);
  const errors = [];
  if (value.objectives.length !== raw.objectives.length) errors.push("objectives: an objective could not be read");
  if (value.rewards.length !== raw.rewards.length) errors.push("rewards: a reward has an unknown kind");
  value.rewards.forEach((r, i) => { if (["item", "skill", "effect", "dna", "journal"].includes(r.kind) && !r.uuid) errors.push(`rewards.${i}.uuid: pick what it gives`); });
  value.rewards.forEach((r, i) => { if (["points", "tree"].includes(r.kind) && !r.treeId) errors.push(`rewards.${i}.treeId: which tree`); if (r.kind === "coins" && !r.coin) errors.push(`rewards.${i}.coin: which currency`); });
  return { value, errors };
}
