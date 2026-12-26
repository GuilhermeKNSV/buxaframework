import { catalog } from "../base/gives.mjs";
import { increaseTarget } from "../../core/trees/rewards.mjs";
import { groupNodes } from "../../core/trees/tree.mjs";

/**
 * What a tree says in a few words (board 134): under a node, what it gives ("Strength +2 · Skill"); under a group, its
 * rule ("At most 4 of 5"). Used by the canvas, the search and the GM's lists.
 * ctx: { L, F, info(uuid) → { name } | null, treeName(id), curName(id) }
 */
export function createTreeSay({ L, F, info = () => null, treeName = () => null, curName = () => null }) {
  const nodes = new WeakMap();
  const groups = new WeakMap();

  const statOf = (w) => catalog().find(increaseTarget(w.target));
  /** What a stat reward changes: "Strength", "Strength modifier". */
  function statName(w, e = statOf(w)) { return !e ? w.target?.key ?? "?" : e.target.field === "mod" ? `${e.label} ${e.sub.toLowerCase()}` : e.label; }

  /** One reward in words. label: the node's own name (a skill called like its node says "Skill"). */
  function gives(w, label = "") {
    if (w.kind === "stat") {
      const e = statOf(w);
      if (e?.noAmount) return e.label;
      const v = w.value ?? 0;
      return `${statName(w, e)} ${v >= 0 ? "+" : "−"}${Math.abs(v)}${w.mode === "percent" ? "%" : ""}`;
    }
    const kind = L(`BUXA.TreeNode.Kind.${w.kind}`);
    if (w.kind === "money") return `${w.amount ?? 1} ${curName(w.cur) ?? ""}`.trim();
    if (w.kind === "tree") return treeName(w.treeId) ?? kind;
    if (["exchange", "upgrade", "remove", "journal"].includes(w.kind)) return kind;
    const name = w.uuid ? info(w.uuid)?.name : null;
    return !name || name.toLowerCase() === label.toLowerCase() ? kind : name;
  }

  /** What a node's first rank gives (kept until the node changes). */
  function node(n) {
    let t = nodes.get(n);
    if (t === undefined) {
      const list = (n.ranks[0]?.rewards ?? []).map((w) => gives(w, n.label));
      t = list.length > 2 ? `${list.slice(0, 2).join(" · ")} +${list.length - 2}` : list.join(" · ");
      nodes.set(n, t);
    }
    return t;
  }

  /** A group's rule, or "". */
  function group(tree, g) {
    let of = groups.get(tree);
    if (!of) { of = new Map(); groups.set(tree, of); }
    if (of.has(g.id)) return of.get(g.id);
    const inside = g.max || g.capstone ? groupNodes(tree, g).filter((id) => id !== g.capstone).length : 0;
    const out = [];
    if (g.openLevel) out.push(F("BUXA.TreeEd.Rule.level", { n: g.openLevel }));
    if (g.openSpent) out.push(F("BUXA.TreeEd.Rule.spent", { n: g.openSpent }));
    if (g.max) out.push(F("BUXA.TreeEd.Rule.max", { n: g.max, of: inside }));
    if (g.capstone && tree.nodes[g.capstone]) out.push(F(g.capAt ? "BUXA.TreeEd.Rule.free" : "BUXA.TreeEd.Rule.freeAll", { n: g.capAt, name: tree.nodes[g.capstone].label || L("BUXA.TreeNode.Unnamed") }));
    const t = out.join(" · ");
    of.set(g.id, t);
    return t;
  }

  /** Everything a search looks at: the name, the lore, what every rank gives. */
  const words = (n) => `${n.label} ${n.lore} ${n.ranks.flatMap((r) => r.rewards.map((w) => gives(w))).join(" ")}`.toLowerCase();

  return { gives, statName, node, group, words };
}
