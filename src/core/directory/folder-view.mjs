import { indexFolders, contentsOf, descendants, sortEntries, searchDocs } from "./model.mjs";

/** The folders from the window's own folder down to the one it shows; [root] when that one is gone. */
export function pathTo(ix, rootId, atId) {
  const out = [];
  for (let f = ix.byId.get(atId), n = 0; f && n < 20; f = ix.byId.get(f.parent), n++) {
    out.unshift(f);
    if (f.id === rootId) return out;
  }
  const root = ix.byId.get(rootId);
  return root ? [root] : [];
}

/**
 * What a folder window shows (owner 2026-12-26): everything inside the chosen folder at any depth, and a row of
 * folders for each step taken into it. Pure.
 * o: { type, at, query, sort } → { root, at, rows: [[{ folder, all, on }]], entries } or null when the folder is gone
 */
export function folderView(folders, docs, rootId, { type, at = rootId, query = "", sort = "manual" } = {}) {
  const ix = indexFolders(folders, type);
  const path = pathTo(ix, rootId, at);
  if (!path.length) return null;
  const here = path.at(-1);
  const rows = path.map((f, i) => {
    const kids = contentsOf(ix, [], f.id, { sort }).folders;
    return kids.length ? [{ folder: f, all: true, on: here === f }, ...kids.map((k) => ({ folder: k, all: false, on: path[i + 1] === k }))] : [];
  }).filter((r) => r.length);
  const inside = descendants(ix, docs, here.id).entries;
  const hits = searchDocs(inside, query);
  // Your own order only means something inside one folder: folder by folder, each in its order.
  const order = [here.id, ...descendants(ix, [], here.id).folders.map((f) => f.id)];
  const list = sort === "manual" ? order.flatMap((id) => sortEntries(inside.filter((d) => d.folder === id), sort)) : sortEntries(inside, sort);
  return { root: path[0], at: here, main: ix.main, rows, entries: hits ? list.filter((d) => hits.has(d.id)) : list };
}

/**
 * Where a new window goes: right to left from the edge of the room, not over a window already open; when there is no
 * free place left, a step away from the last one. taken: [{ left, top, width, height }] → { left, top }
 */
export function freeSpot({ width, height, taken = [], room, top = 120, gap = 10 }) {
  const y0 = Math.max(gap, Math.min(top, room.height - height - gap));
  const hits = (x, y) => taken.some((t) => x < t.left + t.width + gap && x + width + gap > t.left && y < t.top + t.height + gap && y + height + gap > t.top);
  for (const y of [y0, gap, room.height - height - gap]) {
    for (let x = room.width - width - gap; x >= gap; x -= gap) if (y >= gap && !hits(x, y)) return { left: x, top: y };
  }
  const last = taken.at(-1);
  return last ? { left: Math.max(gap, last.left - 26), top: last.top + 26 } : { left: Math.max(gap, room.width - width - gap), top: y0 };
}
