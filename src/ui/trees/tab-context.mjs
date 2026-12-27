import { shapeCards } from "./shape-svg.mjs";
import { treeSvg } from "./tree-svg.mjs";

/**
 * What the Skill trees sidebar tab shows. Pure.
 * input: { trees: [{ id, tree }], people(t) → [learner], recent: [line], query, L, F }
 *   learner: { id, name, img, faces?, learned: [nodeId], pools: [{ cur, name, left }], canRemove } — a shared tree has one: the party
 * → { empty, shapes (nothing yet: the shapes to start from), cards: [card], recent, query, none }
 */
export const ROWS = 5;

export function tabView({ trees, people, recent = [], query = "", L, F }) {
  const q = query.trim().toLowerCase();
  const all = trees.map((t) => ({ ...t, who: people(t) }));
  // The search also finds the trees a character has.
  const cards = all.filter(({ tree, who }) => !q || [tree.name, ...who.map((p) => p.name)].some((x) => x.toLowerCase().includes(q))).map(({ id, tree, who }) => {
    const of = Object.keys(tree.nodes).length;
    const levels = tree.earn.levels;
    // Owner 2026-12-12: only how the tree's own points come with levels; a removed "Points" type (earn.on false)
    // still kept its old "the GM gives them" switch and showed "GM gives points" for ever.
    const earn = tree.earn.on !== false && levels.on ? F(levels.every === 1 ? "BUXA.Tree.EarnLevel1" : "BUXA.Tree.EarnLevels", { n: levels.points, every: levels.every }) : "";
    const row = (p) => {
      const left = p.pools.reduce((n, x) => n + Math.max(0, x.left), 0);
      const n = p.learned.filter((x) => tree.nodes[x]).length;
      return { ...p, left, n, of, done: of ? Math.round((n / of) * 100) : 0, canGive: p.pools.length > 0, canTake: left > 0 };
    };
    return {
      id, name: tree.name, img: tree.img, bg: tree.bg, color: tree.color, svg: treeSvg(tree, new Set(who.flatMap((p) => p.learned))),
      sub: [tree.progress === "shared" ? L("BUXA.Tree.ProgressShort.shared") : "", of === 1 ? L("BUXA.TreeTab.Node1") : F("BUXA.Tree.Nodes", { n: of }), earn].filter(Boolean).join(" · "),
      people: who.slice(0, ROWS).map(row), more: Math.max(0, who.length - ROWS)
    };
  });
  return {
    empty: !trees.length, none: Boolean(trees.length) && !cards.length, query, cards, recent: recent.slice(0, 5),
    shapes: trees.length ? [] : shapeCards(L)
  };
}

/** How long ago, short: "now", "5m", "3h", "2d", then the date. */
export function agoText(ms, now, { L, F }) {
  const min = Math.floor((now - ms) / 60000);
  if (min < 1) return L("BUXA.TreeTab.Ago.now");
  if (min < 60) return F("BUXA.TreeTab.Ago.min", { n: min });
  if (min < 1440) return F("BUXA.TreeTab.Ago.hour", { n: Math.floor(min / 60) });
  if (min < 10080) return F("BUXA.TreeTab.Ago.day", { n: Math.floor(min / 1440) });
  return new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}
