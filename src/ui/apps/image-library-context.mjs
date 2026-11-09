import {
  crumbs, fileName, decodeName, visibleFiles, usedLabel, isFolderFavorite, TILE_SIZES, LIMITS, COLLECTIONS, SOURCES
} from "../../core/media/library.mjs";

/**
 * View for the Buxa Image Library window (design m2d/ImageLibrary). Pure.
 * s: { source, path, query, collection, selected, shown, scan, prefs, used, home, listings, expanded,
 *      folderMode, allowNone, isGM, canUpload, title }
 * listings: Map("source:path" → { dirs, files }) of folders read so far; the tree only shows what is known.
 */
export function buildLibraryView(s, { localize: L, format: F }) {
  const key = (p) => `${s.source}:${p}`;
  const here = s.listings.get(key(s.path));
  const searching = Boolean(s.query.trim()) && s.collection === "all";
  const files = searching ? (s.scan?.images ?? []) : (here?.files ?? []);
  const all = s.folderMode ? [] : visibleFiles({ files, query: s.query, collection: s.collection, prefs: s.prefs, used: s.used ?? new Map() });
  const tiles = all.slice(0, s.shown).map((path) => {
    const u = s.used?.get(path);
    return { path, src: path, name: fileName(path), fav: s.prefs.favImages.includes(path), used: Boolean(u), usedBy: usedLabel(u), sel: path === s.selected };
  });

  // Tree: the source's folders, opened ones show their children.
  const tree = [];
  const walk = (parent, depth) => {
    for (const d of s.listings.get(key(parent))?.dirs ?? []) {
      const open = s.expanded.has(d);
      const known = s.listings.get(key(d));
      tree.push({ path: d, name: decodeName(d.split("/").pop()), indent: 8 + depth * 14, open, leaf: Boolean(known) && !known.dirs.length, on: d === s.path, fav: isFolderFavorite(s.prefs, s.source, d) });
      if (open) walk(d, depth + 1);
    }
  };
  walk("", 0);

  const srcLabel = (v) => L(`BUXA.Lib.Source.${v}`);
  const sel = s.selected;
  const status = s.scan?.busy
    ? F("BUXA.Lib.Scanning", { folders: s.scan.folders, images: s.scan.images.length })
    : s.folderMode ? F("BUXA.Lib.Folders", { n: here?.dirs?.length ?? 0 })
      : F("BUXA.Lib.Count", { n: all.length, folders: here?.dirs?.length ?? 0 }) + (s.scan?.partial && searching ? ` · ${L("BUXA.Lib.Partial")}` : "");
  const loading = !here && !s.error;

  return {
    title: s.title,
    folderMode: s.folderMode,
    sources: SOURCES.map((v) => ({ value: v, label: srcLabel(v), on: v === s.source })),
    query: s.query,
    collections: COLLECTIONS.map((v) => ({ value: v, label: L(`BUXA.Lib.Col.${v}`), on: v === s.collection, star: v === "favorites" })),
    showCollections: !s.folderMode,
    crumbs: crumbs(s.path, srcLabel(s.source)).map((c, i, a) => ({ ...c, last: i === a.length - 1 })),
    canUp: Boolean(s.path),
    folderFav: isFolderFavorite(s.prefs, s.source, s.path),
    canFav: Boolean(s.path),
    atHome: s.home.source === s.source && s.home.path === s.path,
    isGM: s.isGM,
    homeText: `${srcLabel(s.home.source)}${s.home.path ? ` / ${decodeName(s.home.path)}` : ""}`,
    favFolders: s.prefs.favFolders.map((f) => ({ ...f, name: decodeName(f.path.split("/").pop()), on: f.source === s.source && f.path === s.path })),
    tree,
    tiles,
    tileSize: TILE_SIZES[s.prefs.tile],
    tileSizes: Object.keys(TILE_SIZES).map((v) => ({ value: v, label: v.toUpperCase(), on: v === s.prefs.tile })),
    more: all.length > s.shown ? { label: F("BUXA.Lib.ShowMore", { shown: s.shown, total: all.length }) } : null,
    status,
    loading,
    error: s.error ?? "",
    empty: !loading && !s.error && !s.folderMode && !tiles.length
      ? { title: L(s.scan?.busy ? "BUXA.Lib.Empty.Busy" : "BUXA.Lib.Empty.Title"), hint: L(s.scan?.busy ? "BUXA.Lib.Empty.BusyHint" : s.collection !== "all" ? `BUXA.Lib.Empty.${s.collection}` : s.canUpload && !s.query.trim() ? "BUXA.Lib.Empty.Drop" : "BUXA.Lib.Empty.Hint") }
      : null,
    preview: sel ? { src: sel, name: fileName(sel), path: decodeName(sel), fav: s.prefs.favImages.includes(sel), usedBy: usedLabel(s.used?.get(sel)) } : null,
    showPreview: !s.folderMode,
    canUpload: s.canUpload,
    allowNone: s.allowNone,
    pickLabel: L(s.folderMode ? "BUXA.Lib.UseFolder" : "BUXA.Lib.UseImage"),
    canPick: s.folderMode ? true : Boolean(sel),
    limitShown: LIMITS.shown
  };
}
