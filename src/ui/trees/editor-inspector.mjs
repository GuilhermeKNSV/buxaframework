import { rarityLists } from "../base/rarity-lists.mjs";
import { catalog } from "../base/gives.mjs";
import { increaseTarget } from "../../core/trees/rewards.mjs";
import { nodeColor, groupNodes, basePointsOn, basePointsName, TEXT_SIZES } from "../../core/trees/tree.mjs";

/**
 * The tree window's side panel (board 134 A). Pure. What shows depends on what is picked: nothing → the tree · a group ·
 * a line · words · several nodes (one page for all of them) · one node: everything about it on one page.
 * ctx: { localize, format, info(uuid) → { name, img } | null, trees: [{ id, name }], currencies, quests,
 *        abilities: [{ value, label }], classes: [identifier], nodesOf(treeId) → [{ id, label }], counts? }
 */
// Which picker tab a reward's Choose… opens on.
const PICK_TAB = { skill: "skills", item: "items", effect: "effects", dna: "dna", journal: "journals" };
const DROP_HINT = { skill: "skill", effect: "effect", item: "item", journal: "journal", dna: "dna" };
const HELP = ["add", "plus", "line", "select", "view", "menu", "type", "copy", "find"];
const ARRANGE = ["row", "column", "spread", "tidy", "mirror", "chain", "toGroup"];
const NEEDS = ["level", "attribute", "class", "item", "tree", "node", "spent", "dna", "quest"];

/** The rank the panel shows and edits: rankAt, kept inside the one picked node's ranks (an undo can take ranks away). */
export function shownRank(draft, sel, rankAt) {
  const n = sel.nodes.length === 1 ? draft.nodes[sel.nodes[0]] : null;
  return n ? Math.max(0, Math.min(rankAt, n.ranks.length - 1)) : rankAt;
}

export function inspectorView(draft, sel, rankAt, ctx) {
  const { localize: L, format: F } = ctx;
  const seg = (group, key, list, on) => list.map((id) => ({ id, key, label: L(`BUXA.TreeEd.${group}.${id}`), on: on === id }));
  const nodes = sel.nodes.map((id) => draft.nodes[id]).filter(Boolean);
  const named = (x) => ({ id: x.id, label: x.label || L("BUXA.TreeNode.Unnamed") });
  const group = sel.group ? draft.groups.find((x) => x.id === sel.group) : null;
  if (group) return { mode: "group", group: groupView(draft, group, named) };
  const words = sel.text ? (draft.texts ?? []).find((t) => t.id === sel.text) : null;
  if (words) return { mode: "text", text: { ...words, sizes: seg("TextSize", "textSize", TEXT_SIZES, words.size) } };
  const link = sel.link !== null && sel.link !== undefined ? draft.links[sel.link] : null;
  if (link && !nodes.length) {
    const all = Object.values(draft.nodes).map(named);
    const kind = link.or ? "or" : link.both ? "both" : "to";
    return {
      mode: "link",
      link: {
        a: all.map((x) => ({ ...x, on: x.id === link.a })), b: all.map((x) => ({ ...x, on: x.id === link.b })),
        kinds: seg("Link", "linkKind", ["to", "both", "or"], kind), oneWay: kind === "to",
        styles: seg("LineStyle", "linkStyle", ["solid", "dashed", "dotted"], link.style ?? "solid"),
        widths: seg("LineWidth", "linkWidth", ["thin", "normal", "thick"], link.width ?? "normal"),
        color: link.color ?? "#8b95a8", hasColor: Boolean(link.color)
      }
    };
  }
  if (!nodes.length) {
    return {
      mode: "tree", name: draft.name, color: draft.color, img: draft.img, nodes: Object.keys(draft.nodes).length, links: draft.links.length, groups: draft.groups.length,
      help: HELP.map((k) => ({ key: L(`BUXA.TreeEd.Do.${k}.key`), text: L(`BUXA.TreeEd.Do.${k}.text`) })), bg: draft.bg ?? "", flow: draft.flow !== false, names: draft.names !== false, fog: { on: draft.fog?.on === true, ahead: draft.fog?.ahead ?? 1 }
    };
  }
  const same = (k) => (nodes.every((n) => n[k] === nodes[0][k]) ? nodes[0][k] : null);
  const looks = {
    size: seg("Size", "size", ["xs", "sm", "md", "lg", "xl"], same("size")), shape: seg("Shape", "shape", ["square", "round", "diamond", "hex"], same("shape")),
    hidden: seg("Hidden", "hidden", ["no", "shape", "none"], same("hidden"))
  };
  if (nodes.length > 1) {
    const cost = nodes.every((n) => n.ranks[0].cost === nodes[0].ranks[0].cost) ? nodes[0].ranks[0].cost : "";
    return { mode: "many", count: F("BUXA.TreeEd.Selected", { n: nodes.length }), look: looks, ...rarityLists(L, same("rarity") ?? ""), color: nodeColor(nodes[0], draft.color), cost, first: named(nodes[0]).label, arrange: ARRANGE.map((id) => ({ id, label: L(`BUXA.TreeEd.Many.${id}`) })) };
  }
  return nodeView(draft, nodes[0], shownRank(draft, sel, rankAt), looks, ctx, named);
}

function groupView(draft, g, named) {
  // The free node (board 60 B): learned without paying once the rest of the group (or N of it) is.
  const ids = groupNodes(draft, g);
  const inside = ids.map((id) => ({ ...named(draft.nodes[id]), on: id === g.capstone }));
  return {
    name: g.name, color: g.color, bg: g.bg ?? "", inside, hasInside: inside.length > 0, count: ids.length, others: Math.max(0, ids.length - (g.capstone ? 1 : 0)),
    free: Boolean(g.capstone), capAt: g.capAt || "", max: g.max || "", openLevel: g.openLevel || "", openSpent: g.openSpent || ""
  };
}

function nodeView(draft, n, r, looks, ctx, named) {
  const { localize: L } = ctx;
  const ref = (uuid) => { const i = uuid ? ctx.info(uuid) : null; return uuid ? { uuid, name: i?.name ?? L("BUXA.TreeEd.Gone"), img: i?.img ?? "", gone: !i } : null; };
  const opt = (list, on) => list.map((o) => ({ ...o, on: o.id === on }));
  const nodesHere = Object.values(draft.nodes).filter((x) => x.id !== n.id).map(named);
  const rank = n.ranks[r];
  const base = basePointsName(draft, L("BUXA.TreeEd.Points"));
  return {
    mode: "node", look: looks,
    node: {
      label: n.label, img: n.img, color: nodeColor(n, draft.color), hasColor: Boolean(n.color), start: n.start, lore: n.lore, hidden: n.hidden !== "no",
      ...rarityLists(L, n.rarity), fog: { on: n.fog?.on === true, ahead: n.fog?.ahead ?? 1 }
    },
    ranks: n.ranks.map((x, i) => ({ i, label: String(i + 1), on: i === r })), multi: n.ranks.length > 1, first: r === 0,
    rank: {
      i: r, n: r + 1, cost: rank.cost, base,
      // Owner 2026-12-12: the tree's own points are offered only while they can be earned (or this rank still costs them).
      curs: (draft.currencies ?? []).length ? [...(basePointsOn(draft) || !rank.cur ? [{ id: "", name: base, on: !rank.cur }] : []), ...draft.currencies.map((c) => ({ id: c.id, name: c.name, on: c.id === rank.cur }))] : null,
      rewards: rank.rewards.map((w, i) => rewardRow(w, i, ref, ctx))
    },
    // "Each rank after": what ranks 2 and up add, from rank 1 (n.grow); null when they were changed by hand.
    grow: n.ranks.length > 1 ? {
      on: Boolean(n.grow), cost: n.grow?.cost ?? 0,
      rows: n.grow ? n.ranks[0].rewards.flatMap((w, i) => (w.kind === "stat" ? [{ i, label: giveOf(w.target, L).label, value: n.grow.by[i] ?? 0 }] : w.kind === "money" ? [{ i, label: (ctx.currencies ?? []).find((c) => c.id === w.cur)?.name ?? L("BUXA.TreeNode.Kind.money"), value: n.grow.by[i] ?? 0 }] : [])) : []
    } : null,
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
    classes: ctx.classes ?? [], needKinds: NEEDS.map((k) => ({ id: k, label: L(`BUXA.TreeEd.Need.${k}`) }))
  };
}

function rewardRow(w, i, ref, ctx) {
  const L = ctx.localize;
  return {
    i, kind: w.kind, kindLabel: L(`BUXA.TreeNode.Kind.${w.kind}`), pickTab: PICK_TAB[w.kind] ?? "items",
    isStat: w.kind === "stat", isPair: w.kind === "exchange" || w.kind === "upgrade", isTree: w.kind === "tree", isMoney: w.kind === "money", isDna: w.kind === "dna", isThing: ["item", "skill", "effect", "journal", "remove"].includes(w.kind),
    amount: w.amount ?? 1, curs: (ctx.currencies ?? []).map((c) => ({ ...c, on: c.id === w.cur })),
    // Board 101: a DNA given, or evolved from another one, maybe put in a field.
    evolve: w.mode === "evolve", from: ref(w.from),
    modes: ["give", "evolve"].map((m) => ({ id: m, label: L(`BUXA.TreeEd.DnaMode.${m}`), on: (w.mode ?? "give") === m })),
    activates: ["no", "empty", "replace"].map((a) => ({ id: a, label: L(`BUXA.TreeEd.DnaActivate.${a}`), on: (w.activate ?? "no") === a })),
    trees: ctx.trees.map((t) => ({ ...t, on: t.id === w.treeId })),
    a: ref(w.uuid), b: ref(w.to), aHint: L(`BUXA.TreeEd.Drop.${DROP_HINT[w.kind] ?? "from"}`),
    give: w.kind === "stat" ? giveOf(w.target, L) : null, percent: w.mode === "percent", value: w.value ?? 0
  };
}

/** Board 65 A: a stat reward shows what it gives with its icon; clicking opens the Give picker. */
function giveOf(target, L) {
  const e = catalog().find(increaseTarget(target));
  return e ? { label: e.label, sub: e.sub, icon: e.icon, color: e.color, flatOnly: e.flatOnly, noAmount: e.noAmount === true } : { label: target?.key ?? "?", sub: L("BUXA.Gives.Unknown"), icon: "", color: "", flatOnly: false };
}
