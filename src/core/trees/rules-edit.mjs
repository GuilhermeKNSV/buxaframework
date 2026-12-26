import { TREE_LIMITS, defaultCur } from "./tree.mjs";

/**
 * Changes to a tree's rules (the "Points and rules" page, board 134). Pure.
 * A path names one setting: "earn.levels.every", "builds.on", "name"; "cur:<id>.levels.on" is a point type's.
 */
const spot = (path) => { const m = /^cur:([^.]+)\.(.+)$/.exec(path); return m ? { cur: m[1], keys: m[2].split(".") } : { cur: null, keys: path.split(".") }; };
const dig = (o, keys) => keys.reduce((x, k) => x?.[k], o);
const put = (o, [k, ...rest], v) => ({ ...o, [k]: rest.length ? put(o?.[k] ?? {}, rest, v) : v });

export function ruleAt(tree, path) {
  const { cur, keys } = spot(path);
  return dig(cur ? tree.currencies.find((c) => c.id === cur) : tree, keys);
}
export function setRule(tree, path, value) {
  const { cur, keys } = spot(path);
  return cur ? patchCur(tree, cur, (c) => put(c, keys, value)) : put(tree, keys, value);
}

export const patchCur = (t, id, fn) => ({ ...t, currencies: t.currencies.map((c) => (c.id === id ? { ...c, ...fn(c) } : c)) });

/** Ranks paid in a removed point type (`gone`: its id, "" for the tree's own points) move to what the tree gives now. */
function repriced(t, gone) {
  const to = defaultCur(t);
  const nodes = Object.fromEntries(Object.entries(t.nodes).map(([k, n]) => [k, { ...n, ranks: n.ranks.map((r) => ((r.cur || "") === gone ? { ...r, cur: to } : r)) }]));
  return { ...t, nodes };
}
/** How many ranks are paid in a point type ("" = the tree's own points). */
export const paidIn = (t, id) => Object.values(t.nodes).reduce((n, x) => n + x.ranks.filter((r) => (r.cur || "") === id).length, 0);
export const removeCur = (t, id) => repriced({ ...t, currencies: t.currencies.filter((c) => c.id !== id) }, id);
export const removeBase = (t) => (t.currencies.length ? repriced({ ...t, earn: { ...t.earn, on: false } }, "") : t);
export const addBase = (t) => ({ ...t, earn: { ...t.earn, on: true, levels: { ...t.earn.levels, on: true } } });
export const addCur = (t, id, name) => (t.currencies.length >= TREE_LIMITS.currencies ? t : { ...t, currencies: [...t.currencies, { id, name, img: "", color: "#e07a7a", levels: { on: false, every: 1, points: 1 }, gm: true, items: [] }] });

/** The item lists of the rules: "earn" (gives a point) · "quest" · "unlock" · "reset" · "swap" · "refund" (one item) · "cur:<id>". */
const LISTS = {
  earn: ["earn", "item", "uuids"], quest: ["earn", "quests", "uuids"], unlock: ["unlockItems"], reset: ["resetItems"], swap: ["builds", "items"]
};
const change = (t, where, fn) => {
  if (where === "refund") return setRule(t, "refundCost.uuid", fn(t.refundCost.uuid ? [t.refundCost.uuid] : []).at(-1) ?? "");
  if (where.startsWith("cur:")) return patchCur(t, where.slice(4), (c) => ({ items: fn(c.items) }));
  const keys = LISTS[where];
  return keys ? put(t, keys, fn(dig(t, keys) ?? [])) : t;
};
export const addToList = (t, where, uuid) => change(t, where, (l) => [...new Set([...l, uuid])].slice(0, TREE_LIMITS.items));
export const dropFromList = (t, where, uuid) => change(t, where, (l) => l.filter((x) => x !== uuid));
