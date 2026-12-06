/**
 * Buxa directories (M11a; spec directories-tools R1–R12, R45; design m5/ItemsDirectory, owner pick A). Pure.
 * Directories are a view over Foundry's real documents and folders: nothing here creates copies (R3, I10).
 *
 * Folder roles are a versioned flag on real folders (ADR 0001; plan decision for spec Q2):
 *   flags.buxaframework.directory = { schemaVersion: 1, role: "main" | "tab", type: "Item" | "Actor" | "Scene" }
 * Main is found by this flag only, never by name (R6).
 *
 * folder = { id, name, parent: id | null, type, sort, color, flag }   doc = { id, folder: id | null, name, sort, rarity? }
 */
import { isPlainObject } from "../deep.mjs";
import { RARITIES } from "../rarity.mjs";

export const DIRECTORY_VERSION = 1;
export const ROLES = Object.freeze(["main", "tab"]);
export const SORTS = Object.freeze(["manual", "name", "rarity", "newest"]);
/** Folders have no rarity or creation time of their own: those sorts show folders by name. */
const folderSort = (sort) => (sort === "rarity" || sort === "newest" ? "name" : sort);
/** The view of the Main tab (Main folder plus everything not under a custom tab). */
export const MAIN_TAB = "main";

/** The Buxa role of a folder, or null (unknown or unversioned flags are ignored, never misread). */
export function roleOf(flag, type) {
  if (!isPlainObject(flag) || flag.schemaVersion !== DIRECTORY_VERSION || !ROLES.includes(flag.role)) return null;
  return flag.type === type ? flag.role : null;
}

export const roleFlag = (role, type) => ({ schemaVersion: DIRECTORY_VERSION, role, type });

/** Index of a folder set: by id, children, the Main folder and the tabs (ordered by sort, then name). */
export function indexFolders(folders, type) {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const kids = new Map();
  for (const f of folders) {
    const p = f.parent && byId.has(f.parent) ? f.parent : null;
    if (!kids.has(p)) kids.set(p, []);
    kids.get(p).push(f);
  }
  const mains = folders.filter((f) => roleOf(f.flag, type) === "main");
  // More than one flagged Main (two GMs at once): the oldest by sort wins; the others are reported, not deleted.
  const main = mains.sort((a, b) => a.sort - b.sort || a.id.localeCompare(b.id))[0] ?? null;
  const tabs = folders.filter((f) => !f.parent && roleOf(f.flag, type) === "tab")
    .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, undefined, { numeric: true }));
  return { byId, kids, main, extraMains: mains.slice(1), tabs };
}

/** The top-level ancestor of a folder (itself when at root). Bounded walk: a broken parent chain cannot loop. */
export function rootOf(ix, id) {
  let f = ix.byId.get(id);
  for (let n = 0; f?.parent && ix.byId.has(f.parent) && n < 1000; n++) f = ix.byId.get(f.parent);
  return f ?? null;
}

/** Which tab view a folder or document lives in: a tab's id, or MAIN_TAB. */
export function tabOfFolder(ix, folderId) {
  if (!folderId) return MAIN_TAB;
  const top = rootOf(ix, folderId);
  return top && ix.tabs.some((t) => t.id === top.id) ? top.id : MAIN_TAB;
}

const rank = (r) => { const i = RARITIES.indexOf(r); return i < 0 ? -1 : i; };
/** Entries in display order. manual = Foundry's own sort values (R10), never a parallel order. */
export function sortEntries(list, mode = "manual") {
  const byName = (a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true, sensitivity: "base" });
  const out = [...list];
  if (mode === "name") return out.sort(byName);
  if (mode === "rarity") return out.sort((a, b) => rank(b.rarity) - rank(a.rarity) || byName(a, b));
  // Newest first (owner 2026-11-24): by when the document was made; unknown times go last.
  if (mode === "newest") return out.sort((a, b) => (b.created ?? 0) - (a.created ?? 0) || byName(a, b));
  return out.sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || byName(a, b));
}

/**
 * What one tab shows (R8, R45): the Main folder first (on every tab), then the tab's own folders and entries.
 * On the Main tab: Main, then every folder and entry that is not inside a custom tab.
 * → { tab, main: folder | null, folders: [folder], entries: [doc] }   (top level of the view only)
 */
export function viewOf(ix, docs, tab, { sort = "manual" } = {}) {
  const isTab = (id) => ix.tabs.some((t) => t.id === id);
  const active = tab !== MAIN_TAB && isTab(tab) ? tab : MAIN_TAB;
  const parent = active === MAIN_TAB ? null : active;
  const folders = (ix.kids.get(parent) ?? []).filter((f) => f !== ix.main && !(active === MAIN_TAB && isTab(f.id)));
  const entries = docs.filter((d) => (d.folder && ix.byId.has(d.folder) ? d.folder : null) === parent);
  return {
    tab: active, main: ix.main,
    folders: sortEntries(folders, folderSort(sort)),
    entries: sortEntries(entries, sort)
  };
}

/** Folders and entries directly inside one folder (a panel, design option A). */
export function contentsOf(ix, docs, folderId, { sort = "manual" } = {}) {
  return {
    folders: sortEntries(ix.kids.get(folderId) ?? [], folderSort(sort)),
    entries: sortEntries(docs.filter((d) => d.folder === folderId), sort)
  };
}

/** Everything under a folder (folders and entries, at any depth); bounded against a broken tree. */
export function descendants(ix, docs, folderId) {
  const folders = [];
  const seen = new Set([folderId]);
  const queue = [folderId];
  while (queue.length && folders.length < 10000) {
    const id = queue.shift();
    for (const k of ix.kids.get(id) ?? []) if (!seen.has(k.id)) { seen.add(k.id); folders.push(k); queue.push(k.id); }
  }
  const inside = new Set([folderId, ...folders.map((f) => f.id)]);
  return { folders, entries: docs.filter((d) => inside.has(d.folder)) };
}

/**
 * Where a drop lands (R9): an explicit folder wins; blank space is the active tab's root. On the Main tab, blank
 * space is outside every folder (owner 2026-11-12); `create: true` (a new document, R7) goes to the Main folder.
 * → folder id | null (directory root)
 */
export function dropFolder(ix, { folderId = null, tab = MAIN_TAB, create = false }) {
  if (folderId && ix.byId.has(folderId)) return folderId;
  if (tab !== MAIN_TAB && ix.tabs.some((t) => t.id === tab)) return tab;
  return create ? ix.main?.id ?? null : null;
}

/**
 * May a folder move into another (R6, R9, I3)? → { ok: true } | { ok: false, reason }
 * into = null means the directory root.
 */
export function canMoveFolder(ix, folderId, into, { maxDepth = 4 } = {}) {
  const f = ix.byId.get(folderId);
  if (!f) return { ok: false, reason: "missing" };
  if (f === ix.main) return { ok: false, reason: "main" };
  if (ix.tabs.includes(f)) return { ok: false, reason: "tab" };
  if (into === null) return { ok: true };
  const target = ix.byId.get(into);
  if (!target) return { ok: false, reason: "missing" };
  if (target.type !== f.type) return { ok: false, reason: "type" };
  if (into === folderId) return { ok: false, reason: "cycle" };
  for (let p = target, n = 0; p && n < 1000; p = ix.byId.get(p.parent), n++) if (p.id === folderId) return { ok: false, reason: "cycle" };
  // Foundry's own depth limit counts levels from the root.
  const depthOf = (id) => { let d = 1; for (let p = ix.byId.get(id); p?.parent && d < 1000; p = ix.byId.get(p.parent)) d++; return d; };
  // Visited guard: a corrupt parent loop below the folder cannot recurse forever.
  const height = (id, seen = new Set()) => {
    seen.add(id);
    return 1 + Math.max(0, ...(ix.kids.get(id) ?? []).filter((k) => !seen.has(k.id)).map((k) => height(k.id, seen)));
  };
  if (depthOf(into) + height(folderId) > maxDepth) return { ok: false, reason: "depth" };
  return { ok: true };
}

/**
 * Deleting a folder (R5): by default its documents go to Main and its sub-folders come along with them, flattened
 * into Main; only "all" deletes documents. Main itself cannot be deleted (I4).
 * → { ok: false, reason } | { ok: true, moveDocs: [{ id, folder }], deleteFolders: [ids], deleteDocs: [ids] }
 */
export function planDeleteFolder(ix, docs, folderId, mode = "toMain") {
  const f = ix.byId.get(folderId);
  if (!f) return { ok: false, reason: "missing" };
  if (f === ix.main) return { ok: false, reason: "main" };
  const inside = descendants(ix, docs, folderId);
  const deleteFolders = [folderId, ...inside.folders.map((x) => x.id)];
  if (mode === "all") return { ok: true, moveDocs: [], deleteFolders, deleteDocs: inside.entries.map((d) => d.id) };
  const home = ix.main?.id ?? null;
  return { ok: true, moveDocs: inside.entries.map((d) => ({ id: d.id, folder: home })), deleteFolders, deleteDocs: [] };
}

/**
 * After a move, delete or bulk change (R4, I1): every expected document exists exactly once and sits in a folder
 * that exists (or at root). → { ok: true } | { ok: false, missing: [ids], misfiled: [ids], duplicated: [ids] }
 */
export function verifyDocuments(expectedIds, docs, folderIds) {
  const count = new Map();
  for (const d of docs) count.set(d.id, (count.get(d.id) ?? 0) + 1);
  const missing = expectedIds.filter((id) => !count.has(id));
  const duplicated = [...count].filter(([, n]) => n > 1).map(([id]) => id);
  const folders = new Set(folderIds);
  const misfiled = docs.filter((d) => d.folder && !folders.has(d.folder)).map((d) => d.id);
  return missing.length || duplicated.length || misfiled.length ? { ok: false, missing, misfiled, duplicated } : { ok: true };
}

/** The next free tab number (R45: a new tab is created at once with the next free number, no form). */
export function nextTabName(ix) {
  const used = new Set(ix.tabs.map((t) => Number.parseInt(t.name, 10)).filter(Number.isInteger));
  let n = 1;
  while (used.has(n)) n++;
  return String(n);
}

/** Search over names and labels (R35), case- and accent-insensitive; returns matching document ids. */
export function searchDocs(docs, query) {
  const fold = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const q = fold(query).trim();
  if (!q) return null;
  const words = q.split(/\s+/);
  return new Set(docs.filter((d) => { const hay = fold(`${d.name ?? ""} ${d.label ?? ""}`); return words.every((w) => hay.includes(w)); }).map((d) => d.id));
}

/**
 * Deleting a tab keeps everything in it (R5): its folders and documents move to the Main tab (directory root) with
 * their structure intact; only the tab folder itself is deleted. → { ok, moveFolders: [ids], moveDocs: [ids], tab } | { ok: false, reason }
 */
export function planDeleteTab(ix, docs, tabId) {
  const tab = ix.tabs.find((t) => t.id === tabId);
  if (!tab) return { ok: false, reason: "missing" };
  return { ok: true, tab: tabId, moveFolders: (ix.kids.get(tabId) ?? []).map((f) => f.id), moveDocs: docs.filter((d) => d.folder === tabId).map((d) => d.id) };
}

/**
 * Every folder a picked group can move to (owner 2026-12-05, "Move to…"), Main first, then each tab, then the rest,
 * each followed by its subfolders: [{ id, name, path }] where path names the folders above it ("Loot / Ores").
 */
export function folderChoices(ix) {
  const out = [];
  const bySort = (a, b) => a.sort - b.sort || a.name.localeCompare(b.name, undefined, { numeric: true });
  const walk = (f, path, depth) => {
    if (depth > 50) return;
    out.push({ id: f.id, name: f.name, path });
    for (const k of [...(ix.kids.get(f.id) ?? [])].sort(bySort)) walk(k, path ? `${path} / ${f.name}` : f.name, depth + 1);
  };
  const roots = [...(ix.kids.get(null) ?? [])];
  const first = [ix.main, ...ix.tabs].filter((f) => f && roots.includes(f));
  for (const f of [...first, ...roots.filter((f) => !first.includes(f)).sort(bySort)]) walk(f, "", 0);
  return out;
}
