import { indexFolders, sortEntries } from "../directory/model.mjs";

/**
 * What the Place tool lists (owner 2026-12-26: "I have 500 items, I only know the folder"): the sidebar's own folders, in the
 * sidebar's order, opened in place. Pure.
 * folders: [{ id, name, parent, type, sort, color, flag }]   docs: [{ uuid, name, folder, sort, rarity, created, words }]
 */
export const plain = (s) => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** → { folders: [{ id, name, color, depth, count, folders, entries }], entries }. A folder with nothing to place in it is left out. */
export function pickTree(folders, docs, type, { sort = "manual", mainName = "" } = {}) {
  const ix = indexFolders(folders.filter((f) => f.type === type), type), of = new Map([[null, []]]);
  for (const d of docs) { const k = ix.byId.has(d.folder) ? d.folder : null; if (!of.has(k)) of.set(k, []); of.get(k).push(d); }
  const order = (list) => sortEntries(list, sort === "rarity" || sort === "newest" ? "name" : sort), seen = new Set();
  const node = (f, depth) => {
    if (seen.has(f.id)) return null;
    seen.add(f.id);
    const inside = order(ix.kids.get(f.id) ?? []).map((k) => node(k, depth + 1)).filter(Boolean), entries = sortEntries(of.get(f.id) ?? [], sort);
    const count = entries.length + inside.reduce((n, k) => n + k.count, 0), main = f === ix.main;
    return count ? { id: f.id, name: (main && mainName) || f.name, main, color: f.color ?? "", depth, count, folders: inside, entries } : null;
  };
  const roots = ix.kids.get(null) ?? [], first = [ix.main, ...ix.tabs].filter((f) => f && roots.includes(f));
  return { folders: [...first, ...order(roots.filter((f) => !first.includes(f)))].map((f) => node(f, 0)).filter(Boolean), entries: sortEntries(of.get(null), sort) };
}

/** The folders above a thing, outermost first ([] when it is in none). */
export function pathTo(tree, uuid) {
  const walk = (n, path) => { if (n.entries.some((d) => d.uuid === uuid)) return path; for (const f of n.folders) { const hit = walk(f, [...path, f.id]); if (hit) return hit; } return null; };
  return walk(tree, []) ?? [];
}

/**
 * Every word has to be in the thing's name or labels, or in the name of a folder above it.
 * → { things: Set(uuid), counts: Map(folder id → hits), first: uuid | null (a name that fits, before a folder that does) } or null without words
 */
export function findIn(tree, query) {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  const things = new Set(), counts = new Map();
  let first = null, named = null;
  const walk = (n, above) => {
    let hits = 0;
    for (const f of n.folders) { const c = walk(f, `${above} ${plain(f.name)}`); counts.set(f.id, c); hits += c; }
    for (const d of n.entries) {
      const name = plain(d.name), all = `${above} ${name} ${plain(d.words)}`;
      if (!words.every((w) => all.includes(w))) continue;
      hits += 1; things.add(d.uuid); first ??= d.uuid;
      if (words.every((w) => name.includes(w))) named ??= d.uuid;
    }
    return hits;
  };
  walk(tree, "");
  return { things, counts, first: named ?? first };
}

/** The last things picked, newest first; one that is already on the strip keeps its place. */
export const recentWith = (list, uuid, max = 8) => (list.includes(uuid) ? list : [uuid, ...list].slice(0, max));
