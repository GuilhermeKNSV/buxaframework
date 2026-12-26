import { shapeCards } from "./shape-svg.mjs";

/**
 * What the Skill trees sidebar tab shows (board 63, owner pick A). Pure.
 * input: { trees: [{ id, tree }], people(t) → [{ id, name, img, left }] (who has the tree, points left: a shared tree
 *   gives the party's points once), recent: [line], query, L, F }
 * → { empty, shapes (nothing yet: the shapes to start from), cards: [card], recent, query, none }
 */
export function tabView({ trees, people, recent = [], query = "", L, F }) {
  const q = query.trim().toLowerCase();
  const cards = trees.filter(({ tree }) => !q || tree.name.toLowerCase().includes(q)).map((t) => {
    const { id, tree } = t;
    const shared = tree.progress === "shared";
    const who = people(t);
    // Owner 2026-12-12: only how the tree's own points come with levels; a removed "Points" type (earn.on false)
    // still kept its old "the GM gives them" switch and showed "GM gives points" for ever.
    const earn = tree.earn.on !== false && tree.earn.levels.on ? F(tree.earn.levels.every === 1 ? "BUXA.Tree.EarnLevel1" : "BUXA.Tree.EarnLevels", { n: tree.earn.levels.points, every: tree.earn.levels.every }) : "";
    const ready = who.filter((p) => p.left > 0).length;
    const status = shared ? F("BUXA.TreeTab.PartyPoints", { n: who[0]?.left ?? 0 })
      : !who.length ? L("BUXA.TreeTab.NoOne") : ready ? F("BUXA.TreeTab.WithPoints", { n: ready }) : L("BUXA.TreeTab.NoPoints");
    return {
      id, name: tree.name, img: tree.img, bg: tree.bg, color: tree.color,
      sub: [L(`BUXA.Tree.ProgressShort.${tree.progress}`), F("BUXA.Tree.Nodes", { n: Object.keys(tree.nodes).length }), earn].filter(Boolean).join(" · "),
      people: who.slice(0, 6).map((p) => ({ ...p, badge: !shared && p.left > 0 ? String(p.left) : "" })),
      more: Math.max(0, who.length - 6), status, ready: shared ? (who[0]?.left ?? 0) > 0 : ready > 0
    };
  });
  return {
    empty: !trees.length, none: Boolean(trees.length) && !cards.length, query, cards, recent: recent.slice(0, 5),
    shapes: trees.length ? [] : shapeCards(L)
  };
}
