import { nodeIcon } from "../base/gives.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { nodeColor } from "../../core/trees/tree.mjs";
import { whyText } from "./tree-html.mjs";

/**
 * The card shown when hovering a tree node (board 59): like the item card. Pure.
 * node · st (nodeState) · tree · ctx: { info(uuid) → { name, img, rarity } | null, statLabel(target), treeName(id),
 *   localize, format, canRefund, refundsByPlayers, attrName(key)?, nodeName(treeId, nodeId)? }
 * → { name, sub, color, ranks: [{ on }], now: [line], next: { cost, lines } | null, needs: [{ text, ok }], lore, img,
 *     canLearn, canRefund, why, hidden }
 * A line = { text, kind, uuid?, img?, color? } (uuid lines are hoverable / clickable: the granted item, skill, effect).
 */
export function nodeCard(node, st, tree, ctx) {
  const { localize: L, format: F } = ctx;
  if (st.state === "hidden") return { hidden: true, name: L("BUXA.TreeNode.HiddenName"), sub: L("BUXA.TreeNode.HiddenSub"), needs: needLines(st.needs, ctx) };
  const lines = (rank) => (node.ranks[rank]?.rewards ?? []).map((r) => rewardLine(r, ctx));
  const now = [];
  for (let r = 0; r < st.rank; r++) now.push(...lines(r));
  // Board 60 B: a rank may cost a point type; a capstone costs nothing (it comes with its group).
  const cap = st.reason === "capstone" ? tree.groups?.find((g) => g.id === st.capstoneOf) : null;
  const costText = (r) => {
    const cur = r.cur ? tree.currencies?.find((c) => c.id === r.cur) : null;
    if (cur) return F("BUXA.TreeNode.CostCur", { n: r.cost, cur: r.cost === 1 ? singular(cur.name) : cur.name });
    return F(r.cost === 1 ? "BUXA.TreeNode.CostOne" : "BUXA.TreeNode.Cost", { n: r.cost });
  };
  const next = st.rank < st.max ? { cost: node.ranks[st.rank].cost, free: Boolean(cap), costText: cap ? F("BUXA.TreeNode.CapstoneOf", { name: cap.name }) : costText(node.ranks[st.rank]), lines: lines(st.rank) } : null;
  const rarity = node.rarity || "common";
  return {
    name: node.label || L("BUXA.TreeNode.Unnamed"),
    sub: [L(`BUXA.Rarity.${rarity}`), tree.name, st.max > 1 ? F("BUXA.TreeNode.RankOf", { n: st.rank, max: st.max }) : ""].filter(Boolean).join(" · "),
    color: nodeColor(node, tree.color), img: nodeIcon(node),
    ranks: st.max > 1 ? Array.from({ length: st.max }, (_, i) => ({ on: i < st.rank })) : [],
    now: statText(mergeLines(now), F), next: next ? { ...next, lines: statText(next.lines, F) } : null, needs: needLines(st.needs, ctx), lore: node.lore,
    canLearn: st.canLearn === true,
    canRefund: ctx.canRefund === true,
    why: st.canLearn || !next ? "" : cap ? F("BUXA.TreeNode.LearnAll", { name: cap.name || tree.name }) : whyText(L, st.reason, st.groupN),
    maxed: st.state === "maxed"
  };
}

/** "Spores" → "Spore" for a cost of 1 (a currency is named in the plural); "Glass" stays. */
export const singular = (name) => (/[^s]s$/i.test(name ?? "") ? name.slice(0, -1) : name);

function needLines(needs = [], ctx) {
  const { format: F } = ctx;
  const text = (need) => {
    switch (need.kind) {
      case "level": return F("BUXA.TreeNode.Need.level", { n: need.min });
      case "item": return F("BUXA.TreeNode.Need.item", { name: ctx.info(need.uuid)?.name ?? "?" });
      case "attribute": return F("BUXA.TreeNode.Need.attribute", { name: ctx.attrName?.(need.key) ?? need.key, min: need.min });
      case "class": return F("BUXA.TreeNode.Need.class", { names: need.names.map((x) => x.charAt(0).toUpperCase() + x.slice(1)).join(" / ") || "?" });
      case "node": {
        const name = ctx.nodeName?.(need.treeId, need.nodeId) ?? "?";
        return need.treeId ? F("BUXA.TreeNode.Need.nodeIn", { name, tree: ctx.treeName(need.treeId) ?? "?" }) : F("BUXA.TreeNode.Need.node", { name });
      }
      case "spent": return F("BUXA.TreeNode.Need.spent", { n: need.min, where: ctx.groupName?.(need.groupId) ?? "?" });
      // Board 101.
      case "dna": return F(need.how === "active" ? "BUXA.TreeNode.Need.dnaActive" : "BUXA.TreeNode.Need.dna", { name: ctx.info(need.uuid)?.name ?? "?" });
      case "quest": return F("BUXA.TreeNode.Need.quest", { name: ctx.info(need.uuid)?.name ?? "?" });
      default: return F("BUXA.TreeNode.Need.tree", { name: ctx.treeName(need.treeId) ?? "?" });
    }
  };
  return needs.map(({ need, ok }) => ({ ok, text: text(need) }));
}

function rewardLine(r, ctx) {
  const { localize: L, format: F } = ctx;
  const ref = (uuid) => { const i = ctx.info(uuid); return { uuid, name: i?.name ?? "?", img: i?.img ?? "", sub: i?.sub ?? "", color: i ? rarityColorVar(i.rarity ?? "common") : "" }; };
  switch (r.kind) {
    case "stat": return { kind: "stat", value: r.value, mode: r.mode, target: ctx.statLabel(r.target), key: `${r.target.kind}:${r.target.key}:${r.target.field}` };
    case "exchange": { const a = ref(r.uuid); const b = r.to ? ref(r.to) : null; return { kind: "exchange", text: F("BUXA.TreeNode.Exchange", { a: a.name, b: b?.name ?? "?" }), ...b }; }
    case "remove": { const a = ref(r.uuid); return { kind: "remove", text: F("BUXA.TreeNode.Remove", { name: a.name }), ...a }; }
    case "money": return { kind: "money", text: F("BUXA.TreeNode.Money", { n: r.amount, name: ctx.currencyName?.(r.cur) ?? r.cur }), tag: L("BUXA.TreeNode.Kind.money") };
    case "dna": { const a = ref(r.uuid); return { kind: "dna", ...a, text: r.mode === "evolve" ? F("BUXA.TreeNode.DnaEvolves", { a: a.name, b: ref(r.from).name }) : a.name, tag: L("BUXA.TreeNode.Kind.dna") }; }
    case "tree": return { kind: "tree", text: F("BUXA.TreeNode.Unlocks", { name: ctx.treeName(r.treeId) ?? "?" }), tag: L("BUXA.TreeNode.Kind.tree") };
    case "upgrade": { const b = r.to ? ref(r.to) : ref(r.uuid); return { kind: "upgrade", text: F("BUXA.TreeNode.Upgrade", { a: ref(r.uuid).name, b: b.name }), ...b }; }
    default: { const a = ref(r.uuid); return { kind: r.kind, text: a.name, tag: L(`BUXA.TreeNode.Kind.${r.kind}`), ...a }; }
  }
}

/** Ranks that add to the same stat show as one total ("+3% HP" instead of three "+1% HP"). */
function mergeLines(lines) {
  const out = [];
  const stats = new Map();
  for (const l of lines) {
    if (l.kind !== "stat") { out.push(l); continue; }
    const k = `${l.key}:${l.mode}`;
    const prev = stats.get(k);
    if (prev) prev.value = Math.round((prev.value + l.value) * 100) / 100; else { const c = { ...l }; stats.set(k, c); out.push(c); }
  }
  return out;
}

/** "+2% Hit points" once the totals are known. */
const statText = (lines, F) => lines.map((l) => (l.kind !== "stat" ? l : { ...l, text: F("BUXA.TreeNode.Stat", { value: `${l.value >= 0 ? "+" : ""}${l.value}${l.mode === "percent" ? "%" : ""}`, target: l.target }) }));
