/**
 * Image library albums (board 66 C + E, owner 2026-11-21): Buxa folders that exist only in Buxa, one set for the
 * world, made by the GM, seen by everyone. Pictures stay where they are on disk; an album keeps their paths, so a
 * picture can be in several albums and renaming, colouring, nesting, moving or deleting an album never touches a file.
 * Pure. Setting "imageAlbums": { schemaVersion, albums: [{ id, name, color, parent (id | null), images: [path] }] }
 */
export const ALBUMS_VERSION = 1;
export const ALBUM_LIMITS = Object.freeze({ albums: 200, images: 2000, name: 60, depth: 6 });
export const ALBUM_COLORS = Object.freeze(["#d9b25a", "#e07a7a", "#5fd08a", "#7cc8ff", "#c8a0ff", "#ff9ec8", "#e0a35a", "#9098a6"]);

const isStr = (v) => typeof v === "string";
const isHex = (c) => isStr(c) && /^#[0-9a-fA-F]{6}$/.test(c);
const cleanPath = (p) => (isStr(p) ? p.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "") : "");
const okPath = (p) => isStr(p) && p.length > 0 && p.length <= 1024 && !/[<>"]/.test(p) && !p.split(/[\\/]/).includes("..");

export const emptyAlbums = () => ({ schemaVersion: ALBUMS_VERSION, albums: [] });

/** Never throws: bad albums and paths are dropped, a parent that is gone (or a loop) puts the album at the top. */
export function readAlbums(raw) {
  const out = emptyAlbums();
  const seen = new Set();
  for (const a of Array.isArray(raw?.albums) ? raw.albums : []) {
    if (!isStr(a?.id) || !a.id || seen.has(a.id) || out.albums.length >= ALBUM_LIMITS.albums) continue;
    seen.add(a.id);
    out.albums.push({
      id: a.id.slice(0, 40), name: (isStr(a.name) && a.name.trim() ? a.name.trim() : "Album").slice(0, ALBUM_LIMITS.name),
      color: isHex(a.color) ? a.color : ALBUM_COLORS[0], parent: isStr(a.parent) && a.parent ? a.parent : null,
      images: [...new Set((Array.isArray(a.images) ? a.images : []).map(cleanPath).filter(okPath))].slice(0, ALBUM_LIMITS.images)
    });
  }
  const ids = new Set(out.albums.map((a) => a.id));
  for (const a of out.albums) if (a.parent && (!ids.has(a.parent) || a.parent === a.id)) a.parent = null;
  // Loops (a inside b inside a) are broken at the album that closes them.
  for (const a of out.albums) if (a.parent && ancestorsOf(out, a.parent).includes(a.id)) a.parent = null;
  return out;
}

export const albumById = (data, id) => data.albums.find((a) => a.id === id) ?? null;
const childrenOf = (data, id) => data.albums.filter((a) => a.parent === id);

/** [parent, grandparent, …] ids of an album. */
export function ancestorsOf(data, id) {
  const out = [];
  let cur = albumById(data, id)?.parent ?? null;
  while (cur && !out.includes(cur) && out.length < ALBUM_LIMITS.albums) { out.push(cur); cur = albumById(data, cur)?.parent ?? null; }
  return out;
}

/** The album and every album inside it. */
export function descendantsOf(data, id) {
  const out = [];
  const walk = (x) => { for (const c of childrenOf(data, x)) { if (out.includes(c.id)) continue; out.push(c.id); walk(c.id); } };
  walk(id);
  return out;
}

const replace = (data, id, patch) => ({ ...data, albums: data.albums.map((a) => (a.id === id ? { ...a, ...patch } : a)) });

export function addAlbum(data, { id, name, color, parent = null }) {
  if (data.albums.length >= ALBUM_LIMITS.albums) return data;
  const p = parent && albumById(data, parent) && ancestorsOf(data, parent).length + 1 < ALBUM_LIMITS.depth ? parent : null;
  const used = new Set(data.albums.map((a) => a.color));
  const pick = isHex(color) ? color : ALBUM_COLORS.find((c) => !used.has(c)) ?? ALBUM_COLORS[data.albums.length % ALBUM_COLORS.length];
  return { ...data, albums: [...data.albums, { id, name: String(name ?? "").trim().slice(0, ALBUM_LIMITS.name) || "Album", color: pick, parent: p, images: [] }] };
}

export const renameAlbum = (data, id, name) => (String(name ?? "").trim() ? replace(data, id, { name: String(name).trim().slice(0, ALBUM_LIMITS.name) }) : data);
export const colorAlbum = (data, id, color) => (isHex(color) ? replace(data, id, { color }) : data);

/** Into another album (or the top with null); never into itself or something inside it. */
export function moveAlbum(data, id, parent) {
  if (!albumById(data, id)) return data;
  if (parent && (parent === id || !albumById(data, parent) || descendantsOf(data, id).includes(parent))) return data;
  return replace(data, id, { parent: parent || null });
}

/** The album goes; albums inside it move up to its parent. Pictures stay on disk. */
export function deleteAlbum(data, id) {
  const gone = albumById(data, id);
  if (!gone) return data;
  return { ...data, albums: data.albums.filter((a) => a.id !== id).map((a) => (a.parent === id ? { ...a, parent: gone.parent } : a)) };
}

export function addImages(data, id, paths) {
  const a = albumById(data, id);
  if (!a) return { data, added: 0 };
  const fresh = [...new Set(paths.map(cleanPath).filter(okPath))].filter((p) => !a.images.includes(p));
  const images = [...a.images, ...fresh].slice(0, ALBUM_LIMITS.images);
  return { data: replace(data, id, { images }), added: images.length - a.images.length };
}

export function removeImages(data, id, paths) {
  const a = albumById(data, id);
  if (!a) return data;
  const drop = new Set(paths.map(cleanPath));
  return replace(data, id, { images: a.images.filter((p) => !drop.has(p)) });
}

/** Tree rows: albums in name order, children under open parents. → [{ id, name, color, depth, open, leaf, count, on }] */
export function albumRows(data, { expanded = new Set(), current = null } = {}) {
  const rows = [];
  const byName = (list) => [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
  const walk = (parent, depth) => {
    for (const a of byName(childrenOf(data, parent))) {
      const leaf = !childrenOf(data, a.id).length;
      const open = !leaf && (expanded.has(a.id) || ancestorsOf(data, current).includes(a.id));
      rows.push({ id: a.id, name: a.name, color: a.color, depth, open, leaf, count: a.images.length, on: a.id === current });
      if (open) walk(a.id, depth + 1);
    }
  };
  walk(null, 0);
  return rows;
}

/** Where an album can move: the top, or any album that is not it or inside it. → [{ id (null = top), name, depth }] */
export function moveTargets(data, id) {
  const banned = new Set([id, ...descendantsOf(data, id)]);
  const all = albumRows(data, { expanded: new Set(data.albums.map((a) => a.id)) });
  return all.filter((r) => !banned.has(r.id)).map((r) => ({ id: r.id, name: r.name, depth: r.depth, color: r.color }));
}
