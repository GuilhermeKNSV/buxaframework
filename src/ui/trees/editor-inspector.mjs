import { RARITIES, rarityColorVar } from "../../core/rarity.mjs";
import { treeProblems } from "../../core/trees/tree.mjs";

/**
 * The tree editor's side panel (board 59, phase 3). Pure. What shows depends on the selection:
 * nothing → the tree (counts, how to edit, problems) · a group → its name, colour · several nodes → apply to all ·
 * one node → tabs Node / Ranks / Needs / Lore.
 * ctx: { localize, format, info(uuid) → { name, img } | null, trees: [{ id, name }], targets: [{ value, label }] }
 */
export function inspectorView(draft, sel, tab, rankAt, ctx) {
  const { localize: L, format: F } = ctx;
  const nodes = sel.nodes.map((id) => draft.nodes[id]).filter(Boolean);
  if (sel.group) {
    const g = draft.groups.find((x) => x.id === sel.group);
    if (g) return { mode: "group", group: { name: g.name, color: g.color, bg: g.bg ?? "" } };
  }
  if (!nodes.length) {
    return {
      mode: "tree",
      counts: F("BUXA.TreeEd.Counts", { nodes: Object.keys(draft.nodes).length, links: draft.links.length, groups: draft.groups.length }),
      problems: treeProblems(draft).map((p) => L(`BUXA.TreeEd.Problem.${p}`)),
      bg: draft.bg ?? "", flow: draft.flow !== false
    };
  }
  if (nodes.length > 1) return { mode: "many", count: F("BUXA.TreeEd.Selected", { n: nodes.length }) };
  const n = nodes[0];
  const seg = (key, list, on) => list.map((id) => ({ id, key, label: L(`BUXA.TreeEd.${key}.${id}`), on: on === id }));
  const ref = (uuid) => { const i = uuid ? ctx.info(uuid) : null; return uuid ? { uuid, name: i?.name ?? L("BUXA.TreeEd.Gone"), img: i?.img ?? "", gone: !i } : null; };
  const r = Math.min(rankAt, n.ranks.length - 1);
  const rank = n.ranks[r];
  return {
    mode: "node",
    tabs: ["node", "ranks", "needs", "lore"].map((id) => ({ id, label: L(`BUXA.TreeEd.Tab.${id}`), on: tab === id, badge: id === "ranks" ? String(n.ranks.length) : id === "needs" && n.needs.length ? String(n.needs.length) : "" })),
    tab: { node: tab === "node", ranks: tab === "ranks", needs: tab === "needs", lore: tab === "lore" },
    node: {
      label: n.label, img: n.img, color: n.color || "#d9b25a", hasColor: Boolean(n.color), start: n.start, lore: n.lore,
      size: seg("Size", ["sm", "lg"], n.size), shape: seg("Shape", ["square", "round"], n.shape), hidden: seg("Hidden", ["no", "shape", "none"], n.hidden),
      rarities: RARITIES.map((id) => ({ id, label: L(`BUXA.Rarity.${id}`), on: id === n.rarity, color: rarityColorVar(id) }))
    },
    ranks: n.ranks.map((x, i) => ({ i, label: String(i + 1), on: i === r, cost: x.cost, count: x.rewards.length })),
    rankCount: n.ranks.length, multi: n.ranks.length > 1,
    rank: {
      i: r, n: r + 1, cost: rank.cost,
      rewards: rank.rewards.map((w, i) => ({
        i, kind: w.kind, kindLabel: L(`BUXA.TreeNode.Kind.${w.kind}`),
        isStat: w.kind === "stat", isPair: w.kind === "exchange" || w.kind === "upgrade",
        a: ref(w.uuid), b: ref(w.to),
        aHint: L(`BUXA.TreeEd.Drop.${w.kind === "skill" ? "skill" : w.kind === "effect" ? "effect" : w.kind === "item" ? "item" : "from"}`),
        targets: ctx.targets.map((t) => ({ ...t, on: w.target && `${w.target.kind}:${w.target.key}:${w.target.field}` === t.value })),
        flat: w.mode !== "percent", value: w.value ?? 0
      }))
    },
    rewardKinds: ["item", "skill", "effect", "stat", "exchange", "upgrade", "remove"].map((k) => ({ id: k, label: L(`BUXA.TreeNode.Kind.${k}`) })),
    needs: n.needs.map((x, i) => ({
      i, kind: x.kind, isLevel: x.kind === "level", isItem: x.kind === "item", isTree: x.kind === "tree",
      min: x.min, item: ref(x.uuid), trees: ctx.trees.map((t) => ({ ...t, on: t.id === x.treeId }))
    })),
    needKinds: ["level", "item", "tree"].map((k) => ({ id: k, label: L(`BUXA.TreeEd.Need.${k}`) }))
  };
}
