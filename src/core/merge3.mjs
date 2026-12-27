import { deepClone, deepEqual, isPlainObject } from "./deep.mjs";

/**
 * Three-way merge of plain JSON (pure): `base` is what both sides started from, `mine` an unsaved draft, `theirs` what
 * was saved meanwhile somewhere else. What only one side changed is taken from that side; where both changed the same
 * value, the draft wins. Lists of { id } entries merge entry by entry; any other list counts as one value.
 */
export function merge3(base, mine, theirs) {
  if (deepEqual(mine, base)) return deepClone(theirs);
  if (deepEqual(theirs, base) || deepEqual(mine, theirs)) return deepClone(mine);
  if ([base, mine, theirs].every(isPlainObject)) {
    const out = {};
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) mergeKey(out, k, base, mine, theirs);
    return out;
  }
  if ([base, mine, theirs].every(isIdList)) return mergeList(base, mine, theirs);
  return deepClone(mine);
}

const isIdList = (v) => Array.isArray(v) && v.every((e) => isPlainObject(e) && e.id !== undefined);
const has = (o, k) => Object.hasOwn(o, k);

function mergeKey(out, k, base, mine, theirs) {
  // One side has it, the other does not: it was added (keep it) or removed (keep it gone, unless the other changed it).
  if (!has(mine, k) || !has(theirs, k)) {
    const kept = has(mine, k) ? mine[k] : theirs[k];
    if (!has(base, k) || !deepEqual(kept, base[k])) out[k] = deepClone(kept);
    return;
  }
  out[k] = has(base, k) ? merge3(base[k], mine[k], theirs[k]) : deepClone(mine[k]);
}

function mergeList(base, mine, theirs) {
  const map = (l) => Object.fromEntries(l.map((e) => [`#${e.id}`, e]));
  const [b, m, t] = [map(base), map(mine), map(theirs)];
  const merged = {};
  for (const k of new Set([...Object.keys(t), ...Object.keys(m)])) mergeKey(merged, k, b, m, t);
  // The draft's order, unless only the other side moved things.
  const ids = (l) => l.map((e) => `#${e.id}`);
  const first = deepEqual(ids(mine), ids(base)) ? theirs : mine;
  const order = [...new Set([...ids(first), ...ids(theirs), ...ids(mine)])];
  return order.filter((k) => k in merged).map((k) => merged[k]);
}
