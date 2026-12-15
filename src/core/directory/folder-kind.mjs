import { isPlainObject } from "../deep.mjs";

/**
 * Folder kinds (owner 2026-12-12). Folder flag `folder` = { kind: "plain" | "rarity", byType: boolean, order: "high" | "low" }.
 * A rarity folder holds its documents directly; the list groups them into one hidden folder per rarity (items) or
 * kind (actors), and inside it per type, shown only when something of that rarity / type is inside. "Show all" lists
 * everything without the groups, sorted by rarity, then type, then name. Pure.
 *
 * Documents carry: group: { id, rank, label, color } (rarity or actor kind) · sheet: { id, label } | null (type).
 */
export const FOLDER_KINDS = Object.freeze(["plain", "rarity"]);
export const FOLDER_ORDERS = Object.freeze(["high", "low"]);
/** Folder types that can be rarity folders (scenes have no rarity or kind). */
export const RARITY_TYPES = Object.freeze(["Item", "Actor"]);

export function readFolderKind(flag) {
  const f = isPlainObject(flag) ? flag : {};
  return {
    kind: FOLDER_KINDS.includes(f.kind) ? f.kind : "plain",
    byType: f.byType !== false,
    order: FOLDER_ORDERS.includes(f.order) ? f.order : "high"
  };
}

/** The flag to store (null for a plain folder with nothing set, so plain folders keep no Buxa data). */
export function folderKindFlag({ kind = "plain", byType = true, order = "high" } = {}) {
  if (kind !== "rarity") return null;
  return { kind: "rarity", byType: byType !== false, order: FOLDER_ORDERS.includes(order) ? order : "high" };
}

const byName = (a, b) => String(a.name ?? "").localeCompare(String(b.name ?? ""), undefined, { sensitivity: "base", numeric: true });
const rankOf = (d) => (Number.isFinite(d.group?.rank) ? d.group.rank : -1);
const typeOf = (d) => d.sheet?.label ?? "";

/** "Show all": every document, by rarity (highest first unless order "low"), then type, then name. */
export function sortByRarity(docs, { order = "high" } = {}) {
  const dir = order === "low" ? 1 : -1;
  return [...docs].sort((a, b) => dir * (rankOf(a) - rankOf(b)) || typeOf(a).localeCompare(typeOf(b)) || byName(a, b));
}

/**
 * The hidden folders of a rarity folder: one per rarity / kind that has something inside, each with its types.
 * sort(entries) → entries (the list's own sort inside a group). closed: Set of group keys the user folded.
 * → [{ key, id, label, color, count, open, types: [{ key, label, entries }] }]
 */
export function rarityGroups(docs, { byType = true, order = "high", sort = (x) => [...x].sort(byName), closed = new Set(), folderId = "" } = {}) {
  const groups = new Map();
  for (const d of docs) {
    const id = d.group?.id ?? "none";
    if (!groups.has(id)) groups.set(id, { id, rank: rankOf(d), label: d.group?.label ?? "", color: d.group?.color ?? "", docs: [] });
    groups.get(id).docs.push(d);
  }
  const dir = order === "low" ? 1 : -1;
  return [...groups.values()].sort((a, b) => dir * (a.rank - b.rank) || a.label.localeCompare(b.label)).map((g) => {
    const key = `${folderId}:${g.id}`;
    const types = new Map();
    for (const d of g.docs) {
      const t = byType ? (d.sheet?.id ?? "") : "";
      if (!types.has(t)) types.set(t, { key: `${key}:${t}`, label: byType ? typeOf(d) : "", docs: [] });
      types.get(t).docs.push(d);
    }
    const list = [...types.values()].sort((a, b) => a.label.localeCompare(b.label));
    // A single type needs no sub-heading.
    const one = list.length === 1;
    return {
      key, id: g.id, label: g.label, color: g.color, count: g.docs.length, open: !closed.has(key),
      types: list.map((t) => ({ key: t.key, label: one ? "" : t.label, entries: sort(t.docs) }))
    };
  });
}
