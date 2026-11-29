import { isPlainObject } from "../deep.mjs";

/**
 * "Used in" (board 101, owner 2026-11-29): where a document is named across the world's Buxa data — skill tree
 * rewards and needs, quest rewards, shop stock, items that need it, summons that call it… Pure.
 * sources: [{ kind: "item" | "skill" | "tree" | "quest" | "journal" | "summon" | "shop", uuid, name, data }]
 *   data: that document's Buxa flags (any shape; every string in it is looked at).
 * → [{ kind, uuid, name, role, where }] — role: what the link is (reward, need, stock…), where: a tree node's name.
 * A copy from a compendium counts ("Compendium.x.y.Item.abc" names "Item.abc").
 */
const ROLES = [
  ["rewards", "reward"], ["needs", "need"], ["useItem", "needed"], ["material", "recharge"], ["dnaGrants", "dna"],
  ["summon", "summons"], ["auras", "aura"], ["loot", "stock"], ["evolutions", "evolution"], ["unlockItems", "unlocks"],
  ["resetItems", "resets"], ["currencies", "earns"], ["earn", "earns"], ["roleplay", "journal"], ["things", "board"]
];
const MAX_DEPTH = 12;

export function matchesUuid(value, uuid) {
  if (typeof value !== "string" || !value) return false;
  if (value === uuid) return true;
  const parts = uuid.split(".");
  if (parts.length < 2) return false;
  return value.endsWith(`.${parts.at(-2)}.${parts.at(-1)}`) || (value.includes(".") && uuid.endsWith(`.${value}`));
}

function roleOf(path) {
  for (let i = path.length - 1; i >= 0; i -= 1) {
    const hit = ROLES.find(([k]) => k === path[i]);
    if (hit) return hit[1];
  }
  return "linked";
}

export function findUses(uuid, sources) {
  if (typeof uuid !== "string" || !uuid) return [];
  const out = [];
  const seen = new Set();
  for (const src of sources ?? []) {
    if (!src || src.uuid === uuid) continue;
    const walk = (v, path) => {
      if (path.length > MAX_DEPTH) return;
      if (typeof v === "string") {
        if (!matchesUuid(v, uuid)) return;
        const role = roleOf(path);
        const node = path[0] === "tree" && path[1] === "nodes" ? src.data?.tree?.nodes?.[path[2]] : null;
        const where = node ? node.label || node.id || "" : "";
        const key = `${src.uuid}|${role}|${where}`;
        if (!seen.has(key)) { seen.add(key); out.push({ kind: src.kind, uuid: src.uuid, name: src.name ?? "?", role, where }); }
        return;
      }
      if (Array.isArray(v)) { v.forEach((x, i) => walk(x, [...path, String(i)])); return; }
      if (isPlainObject(v)) for (const [k, x] of Object.entries(v)) walk(x, [...path, k]);
    };
    walk(src.data, []);
  }
  return out;
}
