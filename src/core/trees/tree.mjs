import { isPlainObject } from "../deep.mjs";

/**
 * Skill trees (board 59, owner 2026-11-14). Pure. Built for small trees and very large ones (thousands of nodes).
 * A tree is stored on a JournalEntry (flag `tree`):
 * { schemaVersion, name, img, color, look: "framed" | "stars", refunds: "players" | "gm", progress: "individual" | "shared",
 *   earn: { levels: { on, every, points }, gm: bool, item: { on, uuids: [uuid] } },
 *   assigned: [actorId],
 *   nodes: { [id]: node }, links: [{ a, b, both, or }], groups: [{ id, x, y, w, h, color, name, bg }],
 *   bg: picture behind the tree, flow: learned lines glow and flow }
 * node = { id, x, y, size: "sm" | "lg", shape: "square" | "round", img, label, color, rarity, start,
 *          lore, ranks: [{ cost, rewards: [reward] }], needs: [need], hidden: "no" | "shape" | "none" }
 * A link a → b: b can be learned once a is learned ("both": either way, like big passive trees).
 * An "or" link (board 60) is an exclusive choice: learning one end locks the other; it is not a path.
 * reward kinds: item | skill | effect | stat | exchange | upgrade | remove (applied by the trees service, phase 4).
 * need kinds: level { min } · item { uuid } · tree { treeId } (the path itself comes from the links).
 */
export const TREE_VERSION = 1;
export const TREE_LIMITS = Object.freeze({ nodes: 4000, links: 8000, groups: 400, ranks: 20, rewards: 12, needs: 8, text: 4000, name: 80, cost: 99, every: 100, points: 20, coord: 100000 });
export const LOOKS = Object.freeze(["framed", "stars"]);
export const REFUNDS = Object.freeze(["players", "gm"]);
export const PROGRESS = Object.freeze(["individual", "shared"]);
export const SIZES = Object.freeze(["sm", "lg"]);
export const SHAPES = Object.freeze(["square", "round"]);
export const HIDDEN = Object.freeze(["no", "shape", "none"]);
export const REWARD_KINDS = Object.freeze(["item", "skill", "effect", "stat", "exchange", "upgrade", "remove"]);
export const NEED_KINDS = Object.freeze(["level", "item", "tree"]);

const ID = /^[A-Za-z0-9_-]{1,32}$/;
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
    earn: { levels: { on: true, every: 1, points: 1 }, gm: true, item: { on: false, uuids: [] } },
    assigned: [], nodes: {}, links: [], groups: []
  };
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
  } else if (!out.uuid) return null;
  return out;
}

function readNeed(n) {
  if (!isPlainObject(n) || !NEED_KINDS.includes(n.kind)) return null;
  if (n.kind === "level") return { kind: "level", min: int(n.min, 1, 1000, 1) };
  if (n.kind === "item") return uuid(n.uuid) ? { kind: "item", uuid: n.uuid } : null;
  return typeof n.treeId === "string" && n.treeId ? { kind: "tree", treeId: n.treeId } : null;
}

export function readNode(id, n) {
  if (!ID.test(id) || !isPlainObject(n)) return null;
  const ranks = (Array.isArray(n.ranks) ? n.ranks : []).slice(0, TREE_LIMITS.ranks).map((r) => ({
    cost: int(r?.cost, 0, TREE_LIMITS.cost, 1),
    rewards: (Array.isArray(r?.rewards) ? r.rewards : []).slice(0, TREE_LIMITS.rewards).map(readReward).filter(Boolean)
  }));
  return {
    id, x: num(n.x), y: num(n.y),
    size: pick(n.size, SIZES, "sm"), shape: pick(n.shape, SHAPES, "square"),
    img: str(n.img, 400), label: str(n.label, TREE_LIMITS.name), color: color(n.color), rarity: str(n.rarity, 20) || "common",
    start: n.start === true, lore: str(n.lore, TREE_LIMITS.text),
    ranks: ranks.length ? ranks : [{ cost: 1, rewards: [] }],
    needs: (Array.isArray(n.needs) ? n.needs : []).slice(0, TREE_LIMITS.needs).map(readNeed).filter(Boolean),
    hidden: pick(n.hidden, HIDDEN, "no")
  };
}

/** The tree flag, cleaned (unknown version → null). Broken nodes, links and groups are dropped, never misread. */
export function readTree(flag) {
  if (!isPlainObject(flag) || flag.schemaVersion !== TREE_VERSION) return null;
  const nodes = {};
  for (const [id, n] of Object.entries(isPlainObject(flag.nodes) ? flag.nodes : {}).slice(0, TREE_LIMITS.nodes)) {
    const node = readNode(id, n);
    if (node) nodes[id] = node;
  }
  const seen = new Set();
  const links = (Array.isArray(flag.links) ? flag.links : []).slice(0, TREE_LIMITS.links).filter((l) => {
    if (!isPlainObject(l) || !nodes[l.a] || !nodes[l.b] || l.a === l.b) return false;
    const k = [l.a, l.b].sort().join(">");
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).map((l) => (l.or === true ? { a: l.a, b: l.b, both: false, or: true } : { a: l.a, b: l.b, both: l.both === true }));
  const groups = (Array.isArray(flag.groups) ? flag.groups : []).slice(0, TREE_LIMITS.groups).filter((g) => isPlainObject(g) && ID.test(g.id ?? "")).map((g) => ({
    id: g.id, x: num(g.x), y: num(g.y), w: Math.max(40, num(g.w, 200)), h: Math.max(40, num(g.h, 200)), color: color(g.color, "#d9b25a"), name: str(g.name, TREE_LIMITS.name), bg: str(g.bg, 400)
  }));
  const e = isPlainObject(flag.earn) ? flag.earn : {};
  return {
    schemaVersion: TREE_VERSION, name: str(flag.name, TREE_LIMITS.name) || "Skill tree", img: str(flag.img, 400), color: color(flag.color, "#d9b25a"),
    bg: str(flag.bg, 400), flow: flag.flow !== false,
    look: pick(flag.look, LOOKS, "framed"), refunds: pick(flag.refunds, REFUNDS, "players"), progress: pick(flag.progress, PROGRESS, "individual"),
    earn: {
      levels: { on: e.levels?.on !== false, every: int(e.levels?.every, 1, TREE_LIMITS.every, 1), points: int(e.levels?.points, 1, TREE_LIMITS.points, 1) },
      gm: e.gm !== false,
      item: { on: e.item?.on === true, uuids: (Array.isArray(e.item?.uuids) ? e.item.uuids : []).filter(uuid).slice(0, 20) }
    },
    assigned: (Array.isArray(flag.assigned) ? flag.assigned : []).filter((x) => typeof x === "string" && x).slice(0, 200),
    nodes, links, groups
  };
}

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

/** Where a new node can go without overlapping: the bounding box of the tree (for zoom to fit and the minimap). */
export function boundsOf(tree) {
  const ns = Object.values(tree.nodes);
  if (!ns.length) return { x: 0, y: 0, w: 0, h: 0 };
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const n of ns) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); }
  for (const g of tree.groups) { x0 = Math.min(x0, g.x); y0 = Math.min(y0, g.y); x1 = Math.max(x1, g.x + g.w); y1 = Math.max(y1, g.y + g.h); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
