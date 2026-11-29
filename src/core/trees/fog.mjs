import { isPlainObject } from "../deep.mjs";
import { graphOf } from "./tree.mjs";

/**
 * Show only N nodes ahead (board 91; owner fixes 2026-11-29). Pure.
 * tree.fog = { on, ahead } — the whole tree: nodes further than `ahead` steps from what the character can already see
 *   (learned nodes and start nodes) read "?".
 * node.fog = { on, ahead } — from this node on: the nodes after it (following its links) use its `ahead` instead.
 * Steps follow links either way (a path with several branches shows N in each direction). A learned node is never "?".
 */
export const FOG_MAX = 20;
const okAhead = (v) => Number.isInteger(v) && v >= 0 && v <= FOG_MAX;

/** Reads a fog setting ({ on, ahead }); off when broken. */
export function readFog(f) {
  if (!isPlainObject(f) || f.on !== true) return { on: false, ahead: 1 };
  return { on: true, ahead: okAhead(f.ahead) ? f.ahead : 1 };
}

const cache = new WeakMap();

/** The nodes this character sees as "?" because of fog. → Set(nodeId) */
export function foggedNodes(tree, prog) {
  let byTree = cache.get(prog);
  if (byTree?.has(tree)) return byTree.get(tree);
  const out = compute(tree, prog);
  if (!byTree) { byTree = new WeakMap(); cache.set(prog, byTree); }
  byTree.set(tree, out);
  return out;
}

function compute(tree, prog) {
  const treeFog = readFog(tree.fog);
  const starts = Object.values(tree.nodes).filter((n) => readFog(n.fog).on);
  const out = new Set();
  if (!treeFog.on && !starts.length) return out;
  const g = graphOf(tree);
  const ranks = prog?.ranks ?? {};

  // Each node's limit: a node rule reaches every node after it (following links forward), the nearest rule wins;
  // anything else uses the tree's (or none).
  const limit = new Map();
  for (const s of starts) {
    const ahead = readFog(s.fog).ahead;
    const seen = new Set([s.id]);
    let wave = [s.id];
    while (wave.length) {
      const next = [];
      for (const id of wave) {
        for (const b of g.out.get(id) ?? []) {
          if (seen.has(b)) continue;
          seen.add(b);
          if (!readFog(tree.nodes[b]?.fog).on && !limit.has(b)) limit.set(b, ahead);
          next.push(b);
        }
      }
      wave = next;
    }
  }

  // Steps from what is already seen (learned or start nodes), links either way.
  const dist = new Map();
  let wave = Object.values(tree.nodes).filter((n) => (ranks[n.id] ?? 0) > 0 || n.start).map((n) => n.id);
  for (const id of wave) dist.set(id, 0);
  let d = 0;
  while (wave.length) {
    d += 1;
    const next = [];
    for (const id of wave) {
      for (const b of [...(g.out.get(id) ?? []), ...(g.into.get(id) ?? [])]) {
        if (dist.has(b)) continue;
        dist.set(b, d);
        next.push(b);
      }
    }
    wave = next;
  }

  for (const n of Object.values(tree.nodes)) {
    if ((ranks[n.id] ?? 0) > 0 || n.start) continue;
    const lim = limit.has(n.id) ? limit.get(n.id) : treeFog.on ? treeFog.ahead : null;
    if (lim === null) continue;
    if ((dist.get(n.id) ?? Infinity) > lim) out.add(n.id);
  }
  return out;
}
