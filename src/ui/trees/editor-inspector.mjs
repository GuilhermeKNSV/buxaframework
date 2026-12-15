import { catalog } from "../base/gives.mjs";
import { increaseTarget } from "../../core/trees/rewards.mjs";
import { RARITIES, rarityColorVar } from "../../core/rarity.mjs";
import { nodeColor } from "../../core/trees/tree.mjs";
import { treeProblems, groupNodes, basePointsOn, basePointsName } from "../../core/trees/tree.mjs";
// Board 117 A: which picker tab a reward's Choose… opens on.
const PICK_TAB = { skill: "skills", item: "items", effect: "effects", dna: "dna", journal: "journals" };

/**
 * The tree editor's side panel (board 59, phase 3). Pure. What shows depends on the selection:
 * nothing → the tree (counts, how to edit, problems) · a group → its name, colour · several nodes → apply to all ·
 * one node → tabs Node / Ranks / Needs / Lore.
 * ctx: { localize, format, info(uuid) → { name, img } | null, trees: [{ id, name }], targets: [{ value, label }],
 *        abilities: [{ value, label }], classes: [identifier], nodesOf(treeId) → [{ id, label }] (board 60 B) }
 */
/** The rank the panel shows and edits: rankAt, kept inside the one picked node's ranks (an undo can take ranks away). */
export function shownRank(draft, sel, rankAt) {
  const n = sel.nodes.length === 1 ? draft.nodes[sel.nodes[0]] : null;
  return n ? Math.max(0, Math.min(rankAt, n.ranks.length - 1)) : rankAt;
}

export function inspectorView(draft, sel, tab, rankAt, ctx) {
  const { localize: L, format: F } = ctx;
  const nodes = sel.nodes.map((id) => draft.nodes[id]).filter(Boolean);
  if (sel.group) {
    const g = draft.groups.find((x) => x.id === sel.group);
    if (g) {
      // Capstone (board 60 B): one node inside the frame, learned for free once the rest of the group is.
      const inside = groupNodes(draft, g).map((id) => ({ id, label: draft.nodes[id].label || id, on: id === g.capstone }));
      return { mode: "group", group: { name: g.name, color: g.color, bg: g.bg ?? "", inside, hasInside: inside.length > 0 } };
    }
  }
  // Owner 2026-11-29: a picked line.
  const link = sel.link !== null && sel.link !== undefined ? draft.links[sel.link] : null;
  if (link && !nodes.length) {
    const all = Object.values(draft.nodes).map((x) => ({ id: x.id, label: x.label || x.id }));
    const kind = link.or ? "or" : link.both ? "both" : "to";
    return {
      mode: "link",
      link: {
        a: all.map((x) => ({ ...x, on: x.id === link.a })), b: all.map((x) => ({ ...x, on: x.id === link.b })),
        kinds: ["to", "both", "or"].map((id) => ({ id, label: L(`BUXA.TreeEd.Link.${id}`), on: id === kind })), oneWay: kind === "to",
        styles: ["solid", "dashed", "dotted"].map((id) => ({ id, label: L(`BUXA.TreeEd.LineStyle.${id}`), on: id === (link.style ?? "solid") })),
        widths: ["thin", "normal", "thick"].map((id) => ({ id, label: L(`BUXA.TreeEd.LineWidth.${id}`), on: id === (link.width ?? "normal") })),
        color: link.color ?? "#8b95a8", hasColor: Boolean(link.color)
      }
    };
  }
  if (!nodes.length) {
    return {
      mode: "tree",
      counts: F("BUXA.TreeEd.Counts", { nodes: Object.keys(draft.nodes).length, links: draft.links.length, groups: draft.groups.length }),
      problems: treeProblems(draft).map((p) => L(`BUXA.TreeEd.Problem.${p}`)),
      bg: draft.bg ?? "", flow: draft.flow !== false,
      // Board 91: show only N nodes ahead (the whole tree).
      fog: { on: draft.fog?.on === true, ahead: draft.fog?.ahead ?? 1 }
    };
  }
  if (nodes.length > 1) return { mode: "many", count: F("BUXA.TreeEd.Selected", { n: nodes.length }) };
  const n = nodes[0];
  const seg = (key, list, on) => list.map((id) => ({ id, key, label: L(`BUXA.TreeEd.${key}.${id}`), on: on === id }));
  const ref = (uuid) => { const i = uuid ? ctx.info(uuid) : null; return uuid ? { uuid, name: i?.name ?? L("BUXA.TreeEd.Gone"), img: i?.img ?? "", gone: !i } : null; };
  const r = shownRank(draft, sel, rankAt);
  const nodesHere = Object.values(draft.nodes).filter((x) => x.id !== n.id).map((x) => ({ id: x.id, label: x.label || x.id }));
  const opt = (list, on) => list.map((o) => ({ ...o, on: o.id === on }));
  const rank = n.ranks[r];
  return {
    mode: "node",
    tabs: ["node", "ranks", "needs", "lore"].map((id) => ({ id, label: L(`BUXA.TreeEd.Tab.${id}`), on: tab === id, badge: id === "ranks" ? String(n.ranks.length) : id === "needs" && n.needs.length ? String(n.needs.length) : "" })),
    tab: { node: tab === "node", ranks: tab === "ranks", needs: tab === "needs", lore: tab === "lore" },
    node: {
      label: n.label, img: n.img, color: nodeColor(n, draft.color), hasColor: Boolean(n.color), start: n.start, lore: n.lore,
      size: seg("Size", ["xs", "sm", "md", "lg", "xl"], n.size), shape: seg("Shape", ["square", "round", "diamond", "hex"], n.shape), hidden: seg("Hidden", ["no", "shape", "none"], n.hidden).map((o) => ({ ...o, say: L(`BUXA.TreeEd.HiddenSay.${o.id}`) })),
      rarities: RARITIES.map((id) => ({ id, label: L(`BUXA.Rarity.${id}`), on: id === n.rarity, color: rarityColorVar(id) })),
      // Board 91: from this node on, only N nodes ahead.
      fog: { on: n.fog?.on === true, ahead: n.fog?.ahead ?? 1 }
    },
    // Board 117 A: each rank one line, its cost and what it gives.
    ranks: n.ranks.map((x, i) => ({ i, label: String(i + 1), on: i === r, cost: x.cost, count: x.rewards.length,
      costText: `${x.cost} ${x.cur ? (draft.currencies ?? []).find((c) => c.id === x.cur)?.name ?? "" : basePointsName(draft, L("BUXA.TreeEd.Points"))}`,
      sum: x.rewards.map((w) => rewardText(w, ref, ctx, L)).join(", ") || L("BUXA.TreeEd.NothingYet") })),
    rankCount: n.ranks.length, multi: n.ranks.length > 1,
    rank: {
      i: r, n: r + 1, cost: rank.cost,
      // Owner 2026-12-12: the tree's own points are offered only while they can be earned (or this rank still costs them).
      curs: (draft.currencies ?? []).length ? [...(basePointsOn(draft) || !rank.cur ? [{ id: "", name: basePointsName(draft, L("BUXA.TreeEd.Points")), on: !rank.cur }] : []), ...draft.currencies.map((c) => ({ id: c.id, name: c.name, on: c.id === rank.cur }))] : null,
      rewards: rank.rewards.map((w, i) => ({
        i, kind: w.kind, kindLabel: L(`BUXA.TreeNode.Kind.${w.kind}`), pickTab: PICK_TAB[w.kind] ?? "items",
        isStat: w.kind === "stat", isPair: w.kind === "exchange" || w.kind === "upgrade", isTree: w.kind === "tree",
        isMoney: w.kind === "money", amount: w.amount ?? 1,
        // Board 101: a DNA given, or evolved from another one, maybe put in a field.
        isDna: w.kind === "dna", evolve: w.mode === "evolve", from: ref(w.from),
        modes: ["give", "evolve"].map((m) => ({ id: m, label: L(`BUXA.TreeEd.DnaMode.${m}`), on: (w.mode ?? "give") === m })),
        activates: ["no", "empty", "replace"].map((a) => ({ id: a, label: L(`BUXA.TreeEd.DnaActivate.${a}`), on: (w.activate ?? "no") === a })), curs: (ctx.currencies ?? []).map((c) => ({ ...c, on: c.id === w.cur })),
        trees: ctx.trees.map((t) => ({ ...t, on: t.id === w.treeId })),
        a: ref(w.uuid), b: ref(w.to),
        aHint: L(`BUXA.TreeEd.Drop.${w.kind === "skill" ? "skill" : w.kind === "effect" ? "effect" : w.kind === "item" ? "item" : w.kind === "journal" ? "journal" : w.kind === "dna" ? "dna" : "from"}`),
        give: giveOf(w.target, ctx.localize),
        flat: w.mode !== "percent", value: w.value ?? 0
      }))
    },
    rewardKinds: ["item", "skill", "effect", "stat", "exchange", "upgrade", "remove", "tree", "journal", "dna", ...((ctx.currencies ?? []).length ? ["money"] : [])].map((k) => ({ id: k, label: L(`BUXA.TreeNode.Kind.${k}`) })),
    needs: n.needs.map((x, i) => ({
      i, kind: x.kind, word: L(`BUXA.TreeEd.NeedWord.${x.kind}`), pickTab: x.kind === "dna" ? "dna" : "items", isLevel: x.kind === "level", isItem: x.kind === "item", isTree: x.kind === "tree",
      isAttr: x.kind === "attribute", isClass: x.kind === "class", isNode: x.kind === "node", isSpent: x.kind === "spent", isDna: x.kind === "dna", isQuest: x.kind === "quest",
      hows: ["owned", "active"].map((h) => ({ id: h, label: L(`BUXA.TreeEd.DnaHow.${h}`), on: (x.how ?? "owned") === h })),
      quests: (ctx.quests ?? []).map((q) => ({ ...q, on: q.uuid === x.uuid })),
      min: x.min, item: ref(x.uuid), trees: ctx.trees.map((t) => ({ ...t, on: t.id === x.treeId })),
      abilities: (ctx.abilities ?? []).map((a) => ({ ...a, on: a.value === x.key })),
      names: (x.names ?? []).join(", "),
      nodes: x.kind === "node" ? opt(x.treeId ? ctx.nodesOf?.(x.treeId) ?? [] : nodesHere, x.nodeId) : [],
      groups: x.kind === "spent" ? opt(draft.groups.map((g) => ({ id: g.id, label: g.name || g.id })), x.groupId) : []
    })),
    classes: ctx.classes ?? [],
    needKinds: ["level", "attribute", "class", "item", "tree", "node", "spent", "dna", "quest"].map((k) => ({ id: k, label: L(`BUXA.TreeEd.Need.${k}`) }))
  };
}

/** What a reward gives, in a few words (a rank's line). */
function rewardText(w, ref, ctx, L) {
  if (w.kind === "stat") { const g = giveOf(w.target, ctx.localize); const v = w.value ?? 0; return g.noAmount ? g.label : `${g.label} ${v >= 0 ? "+" : ""}${v}${w.mode === "percent" ? "%" : ""}`; }
  if (w.kind === "money") return `${w.amount ?? 1} ${(ctx.currencies ?? []).find((c) => c.id === w.cur)?.name ?? ""}`.trim();
  if (w.kind === "tree") return ctx.trees.find((t) => t.id === w.treeId)?.name ?? L("BUXA.TreeNode.Kind.tree");
  return ref(w.uuid)?.name ?? L(`BUXA.TreeNode.Kind.${w.kind}`);
}

/** Board 65 A: a stat reward shows what it gives with its icon; clicking opens the Give picker. */
function giveOf(target, L) {
  const e = catalog().find(increaseTarget(target));
  return e ? { label: e.label, sub: e.sub, icon: e.icon, color: e.color, flatOnly: e.flatOnly, noAmount: e.noAmount === true } : { label: target?.key ?? "?", sub: L("BUXA.Gives.Unknown"), icon: "", color: "", flatOnly: false };
}
