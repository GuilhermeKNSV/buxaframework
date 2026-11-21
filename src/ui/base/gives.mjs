import { giveCatalog } from "../../core/gives/catalog.mjs";
import { increaseTarget } from "../../core/trees/rewards.mjs";

/**
 * The world's give catalog (board 65), for every window: the item configuration and cards, the tree editor and
 * canvas, the Icons page. Set once at init with how to read the world (setGives); rebuilt after a settings change
 * (invalidateGives, called from the updateSetting hook in gives-setup).
 */
let read = null;
let cached = null;

/** source() → { cfg (normalized progression config), icons (giveIcons setting), L } */
export function setGives(source) { read = source; cached = null; }

/** The world changed what can be given (progression or icon settings): build the catalog again on next use. */
export function invalidateGives() { cached = null; }

/** Built once and kept: the tree canvas asks for icons every frame, so this must stay a plain lookup. */
export function catalog() {
  if (!read) return giveCatalog(null, null, (k) => k);
  if (cached) return cached;
  const { cfg, icons, L } = read();
  cached = giveCatalog(cfg, icons, L);
  return cached;
}

/** "Strength", "Strength modifier", "Mana max"… or the raw key when the world no longer has it. */
export function giveLabel(target) {
  const e = catalog().find(target);
  if (!e) return target?.key ?? "?";
  return target.field === "mod" || target.kind === "resource" ? `${e.label} ${e.sub.toLowerCase()}` : e.label;
}

/** { src, color } for a target's icon, or null when the world does not know it. */
export function giveIcon(target) {
  const e = catalog().find(target);
  return e ? { src: e.icon, color: e.color } : null;
}

/**
 * A skill tree node with no picture of its own shows the icon of the first stat it gives (board 65 C: a node giving
 * +2 Agility shows the Agility icon). "" when it gives no stat the world knows.
 */
export function nodeIcon(node) {
  if (node?.img) return node.img;
  for (const rank of node?.ranks ?? []) {
    for (const w of rank.rewards ?? []) {
      if (w.kind !== "stat") continue;
      const e = catalog().find(increaseTarget(w.target));
      if (e) return e.icon;
    }
  }
  return "";
}

/** The tree's stored form of a catalog target (tree rewards keep "other" for stats and "max" for resources). */
export function treeTargetOf(target) {
  if (target.kind === "stat") return { kind: "other", key: target.key, field: "value" };
  if (target.kind === "resource") return { kind: "resource", key: target.key, field: "max" };
  return { ...target };
}
