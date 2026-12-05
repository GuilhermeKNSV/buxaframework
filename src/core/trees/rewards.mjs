import { STAT_KEYS } from "../gives/catalog.mjs";
import { RETIRED_STATS } from "../gives/retired.mjs";
import { isCategoryTarget } from "../categories/categories.mjs";
/**
 * Skill tree rewards (board 59, phase 4). Pure.
 * Stat rewards are not written anywhere: they count live, like item increases, from every learned rank (so a GM change
 * to a node applies to everyone who learned it, and a refund needs nothing undone). Their editor targets map onto the
 * increase targets Buxa already sums (services/progression bonusIndex):
 *   attribute:<key>:value|mod → attribute (value or modifier) · resource:<id>:max → resource <id> (its max)
 *   other:damageReduction:value → stat damageReduction
 * Items, skills and effects are real documents; each learned rank keeps what it made (the ledger) for an exact refund.
 */
export function increaseTarget(t) {
  if (!t) return null;
  if (t.kind === "attribute") return { kind: "attribute", key: t.key, field: t.field === "mod" ? "mod" : "value" };
  if (t.kind === "resource") return { kind: "resource", key: t.key, field: "value" };
  // Board 65: proficiencies and the combat stats (core/gives/catalog STAT_KEYS).
  if (t.kind === "proficiency" && t.key) return { kind: "proficiency", key: t.key, field: "value" };
  if (t.kind === "other" && (STAT_KEYS.includes(t.key) || Object.hasOwn(RETIRED_STATS, t.key))) return { kind: "stat", key: RETIRED_STATS[t.key] ?? t.key, field: "value" };
  // Board 95 A: a node can give a category bonus (things in Sword +2 damage).
  if (isCategoryTarget(t) && t.key) return { kind: t.kind, key: t.key, field: t.field };
  return null;
}

/**
 * The stat increases a tree gives with this progress. only(nodeId, rank) → bool: count just these ranks (party trees:
 * the ranks this character received). → [{ inc, nodeId, label }]
 * inc = { target, mode, value, activation: "always", discovery: "revealed" } (the shape item increases have; sums count only known discovery states).
 */
export function statIncreases(tree, prog, only = null) {
  const out = [];
  for (const [id, rank] of Object.entries(prog.ranks)) {
    const node = tree.nodes[id];
    if (!node) continue;
    for (let r = 0; r < Math.min(rank, node.ranks.length); r++) {
      if (only && !only(id, r + 1)) continue;
      for (const w of node.ranks[r].rewards) {
        if (w.kind !== "stat") continue;
        const target = increaseTarget(w.target);
        if (target && Number.isFinite(w.value) && w.value !== 0) out.push({ inc: { target, mode: w.mode === "percent" ? "percent" : "flat", value: w.value, activation: "always", discovery: "revealed" }, nodeId: id, label: node.label });
      }
    }
  }
  return out;
}

/**
 * The character's item that "is" a given world / compendium item (for exchange, upgrade, remove): the same document,
 * a copy made from it (Buxa origin flag or Foundry's compendium source), or a skill learned from it.
 * items: [{ id, uuid, flags, stats }] (plain) → id | null
 */
export function matchItem(items, uuid, moduleId = "buxaframework") {
  if (!uuid) return null;
  const hit = items.find((i) => i.uuid === uuid)
    ?? items.find((i) => i.flags?.[moduleId]?.origin === uuid || i.flags?.[moduleId]?.skill?.source === uuid || i.stats?.compendiumSource === uuid);
  return hit?.id ?? null;
}
