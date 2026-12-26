import { isPlainObject } from "../deep.mjs";
import { readFog } from "./fog.mjs";
import { readGroupRules } from "./groups.mjs";
import { RARITY_HEX, cleanRarity } from "../rarity.mjs";

/**
 * Skill trees (board 59, owner 2026-11-14). Pure. Built for small trees and very large ones (thousands of nodes).
 * A tree is stored on a JournalEntry (flag `tree`):
 * { schemaVersion, name, img, color, look: "framed" | "stars", refunds: "players" | "gm", progress: "individual" | "shared",
 *   earn: { levels: { on, every, points }, gm: bool, item: { on, uuids: [uuid] } },
 *   assigned: [actorId],
 *   nodes: { [id]: node }, links: [{ a, b, both, or }], groups: [{ id, x, y, w, h, color, name, bg }],
 *   bg: picture behind the tree, flow: learned lines glow and flow,
 *   currencies: [{ id, name, img, color, levels: { on, every, points }, gm, items: [uuid] }]  (board 60 B: point types),
 *   unlockItems: [uuid] (using one adds this tree to the character), resetItems: [uuid] (using one resets it),
 *   names: names under the nodes, texts: [{ id, x, y, text, size, color }] (free words on the board),
 *   refundCost: { kind: "none" | "money" | "item", cur, amount, uuid } (what taking a point back costs a player),
 *   earn.max: most points from levels, quests and items (0: no limit; the GM's own gifts come on top),
 *   earn.quests: { on, points, uuids } (points per finished quest; no uuids: every quest) (board 134),
 *   builds: { on, swap: "free" | "peace" (out of combat) | "item" (one used up), items: [uuid] } (board 60 C) }
 * A group may have a capstone (a node inside it, learned for free once every other node of the group is learned).
 * Groups may also have rules: core/trees/groups.
 * node.grow (board 134): { cost, by: { [reward index]: n } }: ranks 2+ are made from rank 1 (edit.grown).
 * A rank may cost a currency (`cur`: its id) instead of the tree's points.
 * node = { id, x, y, size: "xs" | "sm" | "md" | "lg" | "xl", shape: "square" | "round" | "diamond" | "hex", img, label, color, rarity, start,
 *          lore, ranks: [{ cost, rewards: [reward] }], needs: [need], hidden: "no" | "shape" | "none" }
 * A link a → b: b can be learned once a is learned ("both": either way, like big passive trees).
 * An "or" link (board 60) is an exclusive choice: learning one end locks the other; it is not a path.
 * reward kinds: item | skill | effect | stat | exchange | upgrade | remove (applied by the trees service, phase 4)
 *   | journal { uuid } (the character's players may read it) | money { cur, amount } (a currency balance; board 100)
 *   | tree { treeId } (board 60: unlocks another tree for the character).
 * need kinds: level { min } · item { uuid } · tree { treeId } · attribute { key, min } · class { names: [identifier] }
 *   · node { treeId ("" = this tree), nodeId } · spent { min, groupId ("" = the whole tree) } (the path comes from the links)
 *   · dna { uuid, how: "owned" | "active" } · quest { uuid: a quest journal marked done } (board 101).
 * reward dna (board 101): { uuid, mode: "give" | "evolve", from? (evolve), activate: "no" | "empty" | "replace" }.
 */
export const TREE_VERSION = 1;
export const TREE_LIMITS = Object.freeze({ nodes: 4000, links: 8000, groups: 400, ranks: 20, rewards: 12, needs: 8, text: 4000, name: 80, cost: 99, every: 100, points: 20, coord: 100000, currencies: 6, items: 20, texts: 60 });
export const LOOKS = Object.freeze(["framed", "stars"]);
export const REFUNDS = Object.freeze(["players", "gm"]);
export const REFUND_COSTS = Object.freeze(["none", "money", "item"]);
export const TEXT_SIZES = Object.freeze(["sm", "md", "lg"]);
export const PROGRESS = Object.freeze(["individual", "shared"]);
// Owner 2026-11-29: more sizes and shapes.
export const SIZES = Object.freeze(["xs", "sm", "md", "lg", "xl"]);
export const SIZE_PX = Object.freeze({ xs: 32, sm: 44, md: 54, lg: 64, xl: 84 });
export const SHAPES = Object.freeze(["square", "round", "diamond", "hex"]);
/** Owner 2026-11-29: a line's own look — colour (#rrggbb), style, width (missing = the tree's usual line). */
export const LINK_STYLES = Object.freeze(["solid", "dashed", "dotted"]);
export const LINK_WIDTHS = Object.freeze(["thin", "normal", "thick"]);
export function readLinkLook(l) {
  const out = {};
  if (typeof l?.color === "string" && /^#[0-9a-f]{6}$/i.test(l.color)) out.color = l.color.toLowerCase();
  if (LINK_STYLES.includes(l?.style) && l.style !== "solid") out.style = l.style;
  if (LINK_WIDTHS.includes(l?.width) && l.width !== "normal") out.width = l.width;
  return out;
}
export const HIDDEN = Object.freeze(["no", "shape", "none"]);
export const REWARD_KINDS = Object.freeze(["item", "skill", "effect", "stat", "exchange", "upgrade", "remove", "tree", "journal", "money", "dna"]);
export const SWAPS = Object.freeze(["free", "peace", "item"]);
export const NEED_KINDS = Object.freeze(["level", "item", "tree", "attribute", "class", "node", "spent", "dna", "quest"]);
// Board 101: a DNA reward gives the DNA (or evolves one into it) and may put it in a field; a DNA need asks for it.
export const DNA_MODES = Object.freeze(["give", "evolve"]);
export const DNA_ACTIVATE = Object.freeze(["no", "empty", "replace"]);
export const DNA_HOW = Object.freeze(["owned", "active"]);

const ID_RE = /^[A-Za-z0-9_-]{1,32}$/;
// An id is a key of plain objects (nodes, ranks, currencies): never one that is already there on every object.
const ID = { test: (v) => typeof v === "string" && ID_RE.test(v) && !(v in Object.prototype) };
const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
const int = (v, min, max, def) => (Number.isInteger(v) && v >= min && v <= max ? v : def);
const num = (v, def = 0) => (Number.isFinite(v) && Math.abs(v) <= TREE_LIMITS.coord ? v : def);
const pick = (v, list, def) => (list.includes(v) ? v : def);
const uuid = (v) => (typeof v === "string" && v.length > 0 && v.length <= 300 ? v : null);
const color = (v, def = "") => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v : def);

export function defaultTree(name = "Skill tree") {
  return {
    schemaVersion: TREE_VERSION, name: str(name, TREE_LIMITS.name) || "Skill tree", img: "", color: "#d9b25a", bg: "", flow: true,
    look: "framed", refunds: "players", progress: "individual",
    earn: { levels: { on: true, every: 1, points: 1 }, gm: true, item: { on: false, uuids: [] }, quests: { on: false, points: 1, uuids: [] }, max: 0 },
    names: true, texts: [], refundCost: { kind: "none", cur: "", amount: 1, uuid: "" },
    assigned: [], nodes: {}, links: [], groups: [], currencies: [], unlockItems: [], resetItems: [],
    builds: { on: true, swap: "free", items: [] }
  };
}

const uuids = (v) => (Array.isArray(v) ? v : []).filter(uuid).slice(0, TREE_LIMITS.items);
const levelsOf = (l, on = true) => ({ on: on ? l?.on !== false : l?.on === true, every: int(l?.every, 1, TREE_LIMITS.every, 1), points: int(l?.points, 1, TREE_LIMITS.points, 1) });
function readCurrency(c) {
  if (!isPlainObject(c) || !ID.test(c.id ?? "")) return null;
  return { id: c.id, name: str(c.name, TREE_LIMITS.name) || "Essence", img: str(c.img, 400), color: color(c.color, "#e07a7a"), levels: levelsOf(c.levels, false), gm: c.gm !== false, items: uuids(c.items) };
}

function readReward(r) {
  if (!isPlainObject(r) || !REWARD_KINDS.includes(r.kind)) return null;
  const out = { kind: r.kind };
  if (uuid(r.uuid)) out.uuid = r.uuid;
  if (uuid(r.to)) out.to = r.to;
  if (uuid(r.branch)) out.branch = r.branch;
  if (r.kind === "stat") {
    out.target = isPlainObject(r.target) ? { kind: str(r.target.kind, 20), key: str(r.target.key, 40), field: str(r.target.field, 20) } : null;
    out.mode = r.mode === "percent" ? "percent" : "flat";
    out.value = Number.isFinite(r.value) ? r.value : 0;
    if (!out.target?.kind) return null;
  } else if (r.kind === "money") {
    if (typeof r.cur !== "string" || !r.cur) return null;
    out.cur = r.cur.slice(0, 40);
    out.amount = int(r.amount, 1, 1000000000, 1);
  } else if (r.kind === "dna") {
    if (!out.uuid) return null;
    out.mode = pick(r.mode, DNA_MODES, "give");
    out.activate = pick(r.activate, DNA_ACTIVATE, "no");
    if (uuid(r.from)) out.from = r.from;
    if (out.mode === "evolve" && !out.from) out.mode = "give";
  } else if (r.kind === "tree") {
    if (typeof r.treeId !== "string" || !r.treeId) return null;
    out.treeId = r.treeId.slice(0, 64);
  } else if (!out.uuid) return null;
  return out;
}

function readNeed(n) {
  if (!isPlainObject(n) || !NEED_KINDS.includes(n.kind)) return null;
  if (n.kind === "level") return { kind: "level", min: int(n.min, 1, 1000, 1) };
  if (n.kind === "item") return uuid(n.uuid) ? { kind: "item", uuid: n.uuid } : null;
  if (n.kind === "attribute") return { kind: "attribute", key: str(n.key, 40) || "str", min: int(n.min, 0, 1000, 10) };
  if (n.kind === "class") return { kind: "class", names: (Array.isArray(n.names) ? n.names : []).map((x) => str(x, 40).trim().toLowerCase()).filter(Boolean).slice(0, 8) };
  if (n.kind === "node") return { kind: "node", treeId: str(n.treeId, 64), nodeId: ID.test(n.nodeId ?? "") ? n.nodeId : "" };
  if (n.kind === "spent") return { kind: "spent", min: int(n.min, 1, 9999, 5), groupId: ID.test(n.groupId ?? "") ? n.groupId : "" };
  if (n.kind === "dna") return uuid(n.uuid) ? { kind: "dna", uuid: n.uuid, how: pick(n.how, DNA_HOW, "owned") } : null;
  if (n.kind === "quest") return uuid(n.uuid) ? { kind: "quest", uuid: n.uuid } : null;
  return typeof n.treeId === "string" && n.treeId ? { kind: "tree", treeId: n.treeId } : null;
}

/** "Each rank after" (board 134): what every rank past the first adds; null when the ranks are set by hand. */
export function readGrow(g) {
  if (!isPlainObject(g)) return null;
  const by = {};
  for (const [k, v] of Object.entries(isPlainObject(g.by) ? g.by : {})) if (/^\d{1,2}$/.test(k) && Number.isFinite(v) && v !== 0) by[k] = v;
  return { cost: int(g.cost, -TREE_LIMITS.cost, TREE_LIMITS.cost, 0), by };
}

function readRefundCost(c) {
  const kind = pick(c?.kind, REFUND_COSTS, "none");
  const out = { kind, cur: str(c?.cur, 40), amount: int(c?.amount, 1, 1000000000, 1), uuid: uuid(c?.uuid) ?? "" };
  return (kind === "money" && !out.cur) || (kind === "item" && !out.uuid) ? { ...out, kind: "none" } : out;
}

const readText = (t) => (isPlainObject(t) && ID.test(t.id ?? "") && str(t.text, 200).trim() ? { id: t.id, x: num(t.x), y: num(t.y), text: str(t.text, 200), size: pick(t.size, TEXT_SIZES, "md"), color: color(t.color, "#e6e9f0") } : null);

export function readNode(id, n) {
  if (!ID.test(id) || !isPlainObject(n)) return null;
  const ranks = (Array.isArray(n.ranks) ? n.ranks : []).slice(0, TREE_LIMITS.ranks).map((r) => ({
    cost: int(r?.cost, 0, TREE_LIMITS.cost, 1), cur: typeof r?.cur === "string" && ID.test(r.cur) ? r.cur : "",
    rewards: (Array.isArray(r?.rewards) ? r.rewards : []).slice(0, TREE_LIMITS.rewards).map(readReward).filter(Boolean)
  }));
  return {
    id, x: num(n.x), y: num(n.y),
    size: pick(n.size, SIZES, "sm"), shape: pick(n.shape, SHAPES, "square"),
    img: str(n.img, 400), label: str(n.label, TREE_LIMITS.name), color: color(n.color), rarity: cleanRarity(n.rarity, "common"),
    start: n.start === true, lore: str(n.lore, TREE_LIMITS.text),
    ranks: ranks.length ? ranks : [{ cost: 1, rewards: [] }],
    needs: (Array.isArray(n.needs) ? n.needs : []).slice(0, TREE_LIMITS.needs).map(readNeed).filter(Boolean),
    hidden: pick(n.hidden, HIDDEN, "no"),
    // Board 91: from this node on, only N nodes ahead show (core/trees/fog).
    fog: readFog(n.fog),
    ...(readGrow(n.grow) ? { grow: readGrow(n.grow) } : {})
  };
}

/** The tree flag, cleaned (unknown version → null). Broken nodes, links and groups are dropped, never misread. */
/**
 * A node's border colour: its own colour, else its rarity's (owner 2026-11-21: picking a rarity changes the border),
 * else the tree's. Common is the plain tier, so a common node keeps the tree's colour.
 */
export function nodeColor(node, treeColor = "#d9b25a") {
  if (node?.color) return node.color;
  const r = node?.rarity;
  return r && r !== "common" && Object.hasOwn(RARITY_HEX, r) ? RARITY_HEX[r] : treeColor || "#d9b25a";
}

export function readTree(flag) {
  if (!isPlainObject(flag) || flag.schemaVersion !== TREE_VERSION) return null;
  const nodes = {};
  for (const [id, n] of Object.entries(isPlainObject(flag.nodes) ? flag.nodes : {}).slice(0, TREE_LIMITS.nodes)) {
    const node = readNode(id, n);
    if (node) nodes[id] = node;
  }
  const seen = new Set();
  const links = (Array.isArray(flag.links) ? flag.links : []).slice(0, TREE_LIMITS.links).filter((l) => {
    if (!isPlainObject(l) || !ID.test(l.a) || !ID.test(l.b) || !nodes[l.a] || !nodes[l.b] || l.a === l.b) return false;
    const k = [l.a, l.b].sort().join(">");
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).map((l) => ({ ...(l.or === true ? { a: l.a, b: l.b, both: false, or: true } : { a: l.a, b: l.b, both: l.both === true }), ...readLinkLook(l) }));
  const groups = (Array.isArray(flag.groups) ? flag.groups : []).slice(0, TREE_LIMITS.groups).filter((g) => isPlainObject(g) && ID.test(g.id ?? "")).map((g) => ({
    id: g.id, x: num(g.x), y: num(g.y), w: Math.max(40, num(g.w, 200)), h: Math.max(40, num(g.h, 200)), color: color(g.color, "#d9b25a"), name: str(g.name, TREE_LIMITS.name), bg: str(g.bg, 400),
    capstone: ID.test(g.capstone) && nodes[g.capstone] ? g.capstone : "", ...readGroupRules(g)
  }));
  const currencies = (Array.isArray(flag.currencies) ? flag.currencies : []).slice(0, TREE_LIMITS.currencies).map(readCurrency).filter(Boolean);
  // A rank priced in a currency the tree no longer has costs the tree's points.
  const curIds = new Set(currencies.map((c) => c.id));
  for (const node of Object.values(nodes)) for (const r of node.ranks) if (r.cur && !curIds.has(r.cur)) r.cur = "";
  const e = isPlainObject(flag.earn) ? flag.earn : {};
  return {
    schemaVersion: TREE_VERSION, name: str(flag.name, TREE_LIMITS.name) || "Skill tree", img: str(flag.img, 400), color: color(flag.color, "#d9b25a"),
    bg: str(flag.bg, 400), flow: flag.flow !== false,
    // Board 91: the whole tree shows only N nodes ahead.
    fog: readFog(flag.fog),
    look: pick(flag.look, LOOKS, "framed"), refunds: pick(flag.refunds, REFUNDS, "players"), progress: pick(flag.progress, PROGRESS, "individual"),
    // Owner 2026-12-12: the tree's own points are the first point type ("Points" unless renamed). Removing them
    // (on: false) turns every way of earning them off, so only the other point types are left.
    earn: {
      on: e.on !== false, name: str(e.name, TREE_LIMITS.name), img: str(e.img, 400), color: color(e.color, ""),
      levels: { on: e.on !== false && e.levels?.on !== false, every: int(e.levels?.every, 1, TREE_LIMITS.every, 1), points: int(e.levels?.points, 1, TREE_LIMITS.points, 1) },
      gm: e.on !== false && e.gm !== false,
      item: { on: e.on !== false && e.item?.on === true, uuids: (Array.isArray(e.item?.uuids) ? e.item.uuids : []).filter(uuid).slice(0, 20) },
      quests: { on: e.on !== false && e.quests?.on === true, points: int(e.quests?.points, 1, TREE_LIMITS.points, 1), uuids: uuids(e.quests?.uuids) },
      max: int(e.max, 0, 9999, 0)
    },
    names: flag.names !== false,
    texts: (Array.isArray(flag.texts) ? flag.texts : []).slice(0, TREE_LIMITS.texts).map(readText).filter(Boolean),
    refundCost: readRefundCost(flag.refundCost),
    assigned: (Array.isArray(flag.assigned) ? flag.assigned : []).filter((x) => typeof x === "string" && x).slice(0, 200),
    nodes, links, groups, currencies, unlockItems: uuids(flag.unlockItems), resetItems: uuids(flag.resetItems),
    builds: { on: flag.builds?.on !== false, swap: pick(flag.builds?.swap, SWAPS, "free"), items: uuids(flag.builds?.items) }
  };
}

/** Whether the tree's own points can be earned at all (not removed, and at least one way to earn them is on). */
export const basePointsOn = (tree) => tree.earn?.on !== false && (tree.earn?.levels?.on === true || tree.earn?.gm === true || tree.earn?.item?.on === true || tree.earn?.quests?.on === true);
/** The point type a new rank costs: the tree's own points while they can be earned, else its first point type. */
export const defaultCur = (tree) => (basePointsOn(tree) || !tree.currencies?.length ? "" : tree.currencies[0].id);
/** The shown name of the tree's own points. */
export const basePointsName = (tree, fallback = "Points") => tree.earn?.name || fallback;

/** Problems that block saving a tree from the editor (the reader silently drops these; the editor says them). */
export function treeProblems(tree) {
  const out = [];
  const nodes = Object.values(tree.nodes);
  if (nodes.length && !nodes.some((n) => n.start)) out.push("no-start");
  if (nodes.length > TREE_LIMITS.nodes) out.push("too-many");
  return out;
}

const graphs = new WeakMap();
/**
 * The tree's links as lookups (built once per tree object; fast on thousands of nodes):
 * → { into: Map(id → [ids that lead to it]), out: Map(id → [ids it leads to]), excl: Map(id → [ids it excludes]) }
 */
export function graphOf(tree) {
  let g = graphs.get(tree);
  if (g) return g;
  const into = new Map();
  const out = new Map();
  const excl = new Map();
  const add = (m, k, v) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
  for (const l of tree.links) {
    if (l.or) { add(excl, l.a, l.b); add(excl, l.b, l.a); continue; }
    add(into, l.b, l.a); add(out, l.a, l.b);
    if (l.both) { add(into, l.a, l.b); add(out, l.b, l.a); }
  }
  g = { into, out, excl };
  graphs.set(tree, g);
  return g;
}

/** The nodes inside a group's frame (by position). */
export const groupNodes = (tree, g) => Object.values(tree.nodes).filter((n) => n.x >= g.x && n.x <= g.x + g.w && n.y >= g.y && n.y <= g.y + g.h).map((n) => n.id);

/** The group whose capstone a node is, or null. */
export const capstoneGroup = (tree, id) => tree.groups.find((g) => g.capstone === id) ?? null;
