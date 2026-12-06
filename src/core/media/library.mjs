/**
 * Buxa Image Library logic (design m2d/ImageLibrary, approved 2026-11-09). Pure: no Foundry, no DOM.
 * Paths are Foundry file paths as the server returns them (URL-encoded); names shown to people are decoded.
 */

export const IMAGE_LIBRARY_VERSION = 1;
export const PREFS_VERSION = 1;
export const IMAGE_EXTENSIONS = Object.freeze(["apng", "avif", "bmp", "gif", "jpeg", "jpg", "png", "svg", "tiff", "webp"]);
export const SOURCES = Object.freeze(["data", "public"]);
export const COLLECTIONS = Object.freeze(["all", "favorites", "recent", "used"]);
export const TILE_SIZES = Object.freeze({ s: 76, m: 96, l: 132 });
export const LIMITS = Object.freeze({ favImages: 500, favFolders: 50, recent: 40, scanFolders: 400, shown: 200, folderTiles: 120 });

const isStr = (v) => typeof v === "string";
const cleanPath = (p) => (isStr(p) ? p.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "") : "");
const safe = (p) => isStr(p) && p.length <= 1024 && !/[<>"]/.test(p) && !p.split(/[\\/]/).includes(".."); // backslashes too: cleanPath turns them into "/"

export function decodeName(s) {
  try { return decodeURIComponent(s); } catch { return s; }
}

/** Last part of a path, decoded ("icons/My%20Sword.webp" → "My Sword.webp"). */
export function fileName(path) {
  return decodeName(String(path ?? "").split("?")[0].split("/").filter(Boolean).pop() ?? "");
}

export function extensionOf(path) {
  const n = fileName(path).toLowerCase();
  const i = n.lastIndexOf(".");
  return i > 0 ? n.slice(i + 1) : "";
}

export function isImagePath(path) {
  return IMAGE_EXTENSIONS.includes(extensionOf(path));
}

export function parentOf(path) {
  const parts = cleanPath(path).split("/").filter(Boolean);
  parts.pop();
  return parts.join("/");
}

/** Folder a file lives in (for opening the library where the current picture is). */
export function folderOf(filePath) {
  return isImagePath(filePath) ? parentOf(filePath) : cleanPath(filePath);
}

/** Breadcrumbs: the root (label = source name) then each folder. */
export function crumbs(path, rootLabel) {
  const parts = cleanPath(path).split("/").filter(Boolean);
  const out = [{ label: rootLabel, path: "" }];
  parts.forEach((p, i) => out.push({ label: decodeName(p), path: parts.slice(0, i + 1).join("/") }));
  return out;
}

// ---------- world setting: home folder

export function defaultImageLibrary() {
  return { home: { source: "data", path: "" } };
}

export function normalizeImageLibrary(raw) {
  const errors = [];
  const value = defaultImageLibrary();
  const h = raw?.home;
  if (h !== undefined) {
    if (!SOURCES.includes(h?.source)) errors.push("home.source: unknown source");
    else value.home.source = h.source;
    if (!safe(h?.path ?? "")) errors.push("home.path: not a usable folder");
    else value.home.path = cleanPath(h.path);
  }
  return { value, errors };
}

// ---------- per-user preferences: favorites, recent, tile size, last place

export function defaultPrefs() {
  return { favImages: [], favFolders: [], recent: [], tile: "m", last: null, start: null, size: null, subfolders: false };
}

/** Never throws, never refuses: bad entries are dropped so one broken value never loses the rest. */
export function normalizePrefs(raw) {
  const v = defaultPrefs();
  const list = (a, cap) => [...new Set((Array.isArray(a) ? a : []).filter((p) => isStr(p) && safe(p)).map(cleanPath).filter(Boolean))].slice(0, cap);
  v.favImages = list(raw?.favImages, LIMITS.favImages);
  v.recent = list(raw?.recent, LIMITS.recent);
  v.favFolders = (Array.isArray(raw?.favFolders) ? raw.favFolders : [])
    .filter((f) => SOURCES.includes(f?.source) && safe(f?.path ?? "") && cleanPath(f.path))
    .map((f) => ({ source: f.source, path: cleanPath(f.path) }))
    .filter((f, i, all) => all.findIndex((g) => g.source === f.source && g.path === f.path) === i)
    .slice(0, LIMITS.favFolders);
  if (raw?.tile in TILE_SIZES) v.tile = raw.tile;
  // Board 66: a folder shows its own pictures; this switch adds the pictures of its subfolders (as before).
  v.subfolders = raw?.subfolders === true;
  if (SOURCES.includes(raw?.last?.source) && safe(raw?.last?.path ?? "")) v.last = { source: raw.last.source, path: cleanPath(raw.last.path) };
  // "Always open here" (right-click a folder): wins over the current picture's folder and the last folder.
  if (SOURCES.includes(raw?.start?.source) && safe(raw?.start?.path ?? "")) v.start = { source: raw.start.source, path: cleanPath(raw.start.path) };
  const w = Number(raw?.size?.w), h = Number(raw?.size?.h);
  if (Number.isFinite(w) && Number.isFinite(h)) v.size = { w: Math.round(Math.min(2400, Math.max(640, w))), h: Math.round(Math.min(1600, Math.max(420, h))) };
  return { value: v, errors: [] };
}

/** Where a picture most likely lives: Foundry's own icons are core data, everything else user data. */
export function guessSource(path) {
  return /^(icons|ui|cards|sounds)\//.test(cleanPath(path)) ? "public" : "data";
}

export function toggleImageFavorite(prefs, path) {
  const p = cleanPath(path);
  const has = prefs.favImages.includes(p);
  return { ...prefs, favImages: has ? prefs.favImages.filter((x) => x !== p) : [p, ...prefs.favImages].slice(0, LIMITS.favImages) };
}

export function toggleFolderFavorite(prefs, source, path) {
  const p = cleanPath(path);
  if (!p) return prefs;
  const has = prefs.favFolders.some((f) => f.source === source && f.path === p);
  return { ...prefs, favFolders: has ? prefs.favFolders.filter((f) => !(f.source === source && f.path === p)) : [...prefs.favFolders, { source, path: p }].slice(0, LIMITS.favFolders) };
}

export function isFolderFavorite(prefs, source, path) {
  return prefs.favFolders.some((f) => f.source === source && f.path === cleanPath(path));
}

/** Where the library opens: your "always open here" folder, else the current picture's folder, else the last folder, else home. */
export function openingFolder(prefs, current, home, { last = false } = {}) {
  if (prefs.start) return prefs.start;
  // Character pictures (owner 2026-11-14): always the folder used last, not the folder of the picture already set.
  if (last && prefs.last) return prefs.last;
  if (current) return { source: guessSource(current), path: folderOf(current) };
  return prefs.last ?? home;
}

/** A picked image goes first in Recent (once). */
export function pushRecent(prefs, path) {
  const p = cleanPath(path);
  if (!p) return prefs;
  return { ...prefs, recent: [p, ...prefs.recent.filter((x) => x !== p)].slice(0, LIMITS.recent) };
}

// ---------- images in use

/**
 * Which documents use which image. owners: [{ label, paths: [img, ...] }].
 * Returns Map(path → [labels]) (at most 3 labels kept per path, plus a count).
 */
export function usedImages(owners) {
  const used = new Map();
  for (const o of owners ?? []) {
    for (const raw of new Set((o?.paths ?? []).filter(isStr).map(cleanPath).filter(Boolean))) {
      const e = used.get(raw) ?? { labels: [], count: 0 };
      e.count += 1;
      if (e.labels.length < 3 && o.label && !e.labels.includes(o.label)) e.labels.push(o.label);
      used.set(raw, e);
    }
  }
  return used;
}

export function usedLabel(entry) {
  if (!entry) return "";
  const more = entry.count - entry.labels.length;
  return more > 0 ? `${entry.labels.join(", ")} +${more}` : entry.labels.join(", ");
}

// ---------- what the grid shows

/**
 * files: paths in the current folder (or the scan of it and its subfolders when searching).
 * Collections other than "all" list from the whole library (favorites, recent, used), not the folder.
 */
export function visibleFiles({ files = [], query = "", collection = "all", prefs = defaultPrefs(), used = new Map() }) {
  let list;
  if (collection === "favorites") list = prefs.favImages;
  else if (collection === "recent") list = prefs.recent;
  else if (collection === "used") list = [...used.keys()].filter(isImagePath).sort((a, b) => fileName(a).localeCompare(fileName(b)));
  else list = files.filter(isImagePath);
  const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length) list = list.filter((p) => { const n = decodeName(p).toLowerCase(); return words.every((w) => n.includes(w)); });
  return list;
}

// ---------- search across subfolders

/**
 * Walk a folder and its subfolders (breadth first) and gather image paths.
 * browse(target) → { dirs, files }. Stops at LIMITS.scanFolders folders or when signal.aborted.
 * onProgress({ folders, images, found }) after each folder (found: the images so far, read-only). Unreadable folders are skipped.
 */
export async function scanFolder(browse, target, { maxFolders = LIMITS.scanFolders, onProgress, signal, parallel = 6 } = {}) {
  const queue = [cleanPath(target)];
  const seen = new Set();
  const images = [];
  let partial = false;
  // Several folders are read at once (one server round trip each); results are added in queue order, so the
  // order stays the same as a one-by-one breadth-first walk.
  while (queue.length) {
    if (signal?.aborted) return { images, folders: seen.size, partial: true, aborted: true };
    if (seen.size >= maxFolders) { partial = true; break; }
    const batch = [];
    while (queue.length && batch.length < parallel && seen.size < maxFolders) {
      const dir = queue.shift();
      if (seen.has(dir)) continue;
      seen.add(dir);
      batch.push(dir);
    }
    if (!batch.length) continue;
    const results = await Promise.all(batch.map((dir) => Promise.resolve().then(() => browse(dir)).catch(() => null)));
    if (signal?.aborted) return { images, folders: seen.size, partial: true, aborted: true };
    for (const res of results) {
      for (const f of res?.files ?? []) if (isImagePath(f)) images.push(f);
      for (const d of res?.dirs ?? []) queue.push(cleanPath(d));
    }
    onProgress?.({ folders: seen.size, images: images.length, found: images });
  }
  return { images, folders: seen.size, partial, aborted: false };
}

/** Keyboard move in the grid: arrows by one tile or one row. Returns the new index (clamped). */
export function moveIndex(index, key, count, perRow) {
  if (!count) return -1;
  const i = index < 0 ? 0 : index;
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -perRow, ArrowDown: perRow, Home: -Infinity, End: Infinity }[key];
  if (step === undefined) return index;
  if (index < 0) return 0;
  return Math.max(0, Math.min(count - 1, i + step));
}

/**
 * Folder tiles (board 66 A): each subfolder with a peek of up to 4 of its own pictures and how many it holds.
 * listing(path) → { dirs, files } | undefined (not read yet: no peek, count unknown).
 * → [{ path, name, peek: [path], count (number | null), folders (number | null) }]
 */
export function folderTiles(dirs, listing) {
  return (dirs ?? []).map((d) => {
    const l = listing(d);
    const pics = l ? l.files.filter(isImagePath) : null;
    return { path: d, name: decodeName(cleanPath(d).split("/").pop() ?? ""), peek: pics ? pics.slice(0, 4) : [], count: pics ? pics.length : null, folders: l ? l.dirs.length : null };
  });
}

/** A new folder name: no slashes, no dots at the ends, nothing the server refuses; "" when unusable. */
export function folderName(raw) {
  const n = String(raw ?? "").trim().replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").replace(/^\.+|\.+$/g, "").trim();
  return n.length > 80 ? n.slice(0, 80).trim() : n;
}

/**
 * Folder names for the rarity labels (localized, so a translation may hold "/" or other characters a folder name
 * cannot): each made safe with folderName, empty or repeated ones dropped, and those already in `have` (lowercase) skipped.
 */
export function rarityFolderNames(labels, have = new Set()) {
  const out = [];
  const seen = new Set(have);
  for (const raw of labels) {
    const n = folderName(raw);
    if (!n || seen.has(n.toLowerCase())) continue;
    seen.add(n.toLowerCase());
    out.push(n);
  }
  return out;
}
