import {
  crumbs, fileName, decodeName, folderName, visibleFiles, usedLabel, isFolderFavorite, folderTiles, TILE_SIZES, LIMITS, COLLECTIONS, SOURCES
} from "../../core/media/library.mjs";
import { ALL_RARITIES, rarityOfName, rarityColorVar } from "../../core/rarity.mjs";
import { albumById, albumRows, ancestorsOf } from "../../core/media/albums.mjs";

/**
 * View for the Buxa Image Library window (design m2d/ImageLibrary; board 66 A + C + E). Pure.
 * s: { source, path, query, collection, selected, shown, scan, prefs, used, home, listings, expanded,
 *      folderMode, allowNone, isGM, canUpload, title, album (id | null), albums (readAlbums), albumOpen (Set),
 *      back: [], forward: [] }
 * listings: Map("source:path" → { dirs, files }) of folders read so far; the tree only shows what is known.
 * The grid shows the folder's subfolders as tiles (a peek of 4 pictures each), then its pictures: its own, or with
 * its subfolders' when the switch is on or when searching. An open album shows the album's pictures.
 */
export function buildLibraryView(s, { localize: L, format: F }) {
  const key = (p) => `${s.source}:${p}`;
  const here = s.listings.get(key(s.path));
  const albums = s.albums ?? { albums: [] };
  const album = s.album ? albumById(albums, s.album) : null;
  const searching = Boolean(String(s.query ?? "").trim());
  const deep = searching || s.prefs.subfolders === true;
  // An album, else the folder with its subfolders (the scan), else just the folder's own pictures.
  const files = album ? album.images : deep ? s.scan?.images ?? here?.files ?? [] : here?.files ?? [];
  const all = s.folderMode ? [] : visibleFiles({ files, query: s.query, collection: album ? "all" : s.collection, prefs: s.prefs, used: s.used ?? new Map() });
  const tiles = all.slice(0, s.shown).map((path) => {
    const u = s.used?.get(path);
    return { path, src: path, name: fileName(path), fav: s.prefs.favImages.includes(path), used: Boolean(u), usedBy: usedLabel(u), sel: path === s.selected };
  });
  // The folder-safe form of each label: what rarityFolders made on disk.
  const labels = Object.fromEntries(ALL_RARITIES.map((r) => [r, folderName(L(`BUXA.Rarity.${r}`))]));
  const rarityOf = (name) => { const r = rarityOfName(name, labels); return r ? rarityColorVar(r) : ""; };

  // Folder tiles (board 66 A): only in a folder, not while searching, not in Favorites/Recent/In use.
  const showFolders = !album && !searching && (s.folderMode || s.collection === "all");
  const folders = showFolders && here ? folderTiles(here.dirs.slice(0, LIMITS.folderTiles), (d) => s.listings.get(key(d))).map((f) => ({
    ...f, rarity: rarityOf(f.name), countText: f.count === null ? "" : F(f.count === 1 ? "BUXA.Lib.OnePicture" : "BUXA.Lib.Pictures", { n: f.count })
  })) : [];

  // Tree: the source's folders, opened ones show their children.
  const tree = [];
  const walk = (parent, depth) => {
    for (const d of s.listings.get(key(parent))?.dirs ?? []) {
      const open = s.expanded.has(d);
      const known = s.listings.get(key(d));
      const name = decodeName(d.split("/").pop());
      tree.push({ path: d, name, rarity: rarityOf(name), indent: 8 + depth * 14, open, leaf: Boolean(known) && !known.dirs.length, on: !album && d === s.path, fav: isFolderFavorite(s.prefs, s.source, d) });
      if (open) walk(d, depth + 1);
    }
  };
  walk("", 0);

  const srcLabel = (v) => L(`BUXA.Lib.Source.${v}`);
  const sel = s.selected;
  const status = album ? F("BUXA.Lib.AlbumCount", { n: all.length })
    : s.scan?.busy && deep ? F("BUXA.Lib.Scanning", { folders: s.scan.folders, images: s.scan.images.length })
      : s.folderMode ? F("BUXA.Lib.Folders", { n: here?.dirs?.length ?? 0 })
        : deep ? F("BUXA.Lib.Count", { n: all.length, folders: Math.max(0, (s.scan?.folders ?? 1) - 1) }) + (s.scan?.partial && s.collection === "all" ? ` · ${L("BUXA.Lib.Partial")}` : "")
          : F("BUXA.Lib.CountHere", { n: all.length, folders: here?.dirs?.length ?? 0 });
  const loading = !album && !here && !s.error;
  const path = album
    ? [{ label: L("BUXA.Lib.Albums"), path: "", album: "", last: false }, ...ancestorsOf(albums, album.id).reverse().map((id) => ({ label: albumById(albums, id).name, album: id, last: false })), { label: album.name, album: album.id, last: true }]
    : crumbs(s.path, srcLabel(s.source)).map((c, i, a) => ({ ...c, last: i === a.length - 1 }));
  const emptyKey = s.scan?.busy && deep ? "Busy" : null;

  return {
    title: s.title,
    folderMode: s.folderMode,
    sources: SOURCES.map((v) => ({ value: v, label: srcLabel(v), on: !album && v === s.source })),
    query: s.query,
    searchHint: album ? F("BUXA.Lib.SearchAlbum", { album: album.name }) : s.path ? F("BUXA.Lib.SearchIn", { folder: decodeName(s.path.split("/").pop()) }) : L("BUXA.Lib.Search"),
    collections: COLLECTIONS.map((v) => ({ value: v, label: L(`BUXA.Lib.Col.${v}`), on: !album && v === s.collection, star: v === "favorites" })),
    showCollections: !s.folderMode,
    crumbs: path,
    inAlbum: Boolean(album),
    canBack: (s.back?.length ?? 0) > 0, canForward: (s.forward?.length ?? 0) > 0,
    canUp: album ? true : Boolean(s.path),
    canNewFolder: !album && s.canWrite,
    folderFav: !album && isFolderFavorite(s.prefs, s.source, s.path),
    canFav: !album && Boolean(s.path),
    // Bottom of the tree: where the library opens first (your folder), else the world's home.
    opensCap: L(s.prefs.start ? "BUXA.Lib.OpensCap" : "BUXA.Lib.HomeCap"),
    homeText: ((f) => `${srcLabel(f.source)}${f.path ? ` / ${decodeName(f.path)}` : ""}`)(s.prefs.start ?? s.home),
    favFolders: s.prefs.favFolders.map((f) => ({ ...f, name: decodeName(f.path.split("/").pop()), on: !album && f.source === s.source && f.path === s.path })),
    // Albums (board 66 C + E): the GM makes them, everyone sees them.
    albums: albumRows(albums, { expanded: s.albumOpen ?? new Set(), current: album?.id ?? null }).map((r) => ({ ...r, indent: 8 + r.depth * 14 })),
    showAlbums: !s.folderMode && (s.isGM || albums.albums.length > 0),
    canEditAlbums: s.isGM && !s.folderMode,
    tree,
    folders,
    showFolderHead: folders.length > 0 || (showFolders && s.canWrite),
    canNewFolderTile: showFolders && s.canWrite,
    foldersCap: F("BUXA.Lib.FoldersN", { n: folders.length }),
    picturesCap: album ? F("BUXA.Lib.AlbumPictures", { n: all.length }) : F(deep && !searching ? "BUXA.Lib.PicturesDeep" : "BUXA.Lib.PicturesIn", { n: all.length, folder: decodeName(s.path.split("/").pop() || srcLabel(s.source)) }),
    showSubToggle: !album && !searching && !s.folderMode && s.collection === "all",
    subfolders: s.prefs.subfolders === true,
    tiles,
    tileSize: TILE_SIZES[s.prefs.tile],
    tileSizes: Object.keys(TILE_SIZES).map((v) => ({ value: v, label: v.toUpperCase(), on: v === s.prefs.tile })),
    more: all.length > s.shown ? { label: F("BUXA.Lib.ShowMore", { shown: s.shown, total: all.length }) } : null,
    status,
    loading,
    error: s.error ?? "",
    empty: !loading && !s.error && !s.folderMode && !tiles.length && !folders.length
      ? { title: L(emptyKey ? "BUXA.Lib.Empty.Busy" : album ? "BUXA.Lib.Empty.Album" : "BUXA.Lib.Empty.Title"), hint: L(emptyKey ? "BUXA.Lib.Empty.BusyHint" : album ? (s.isGM ? "BUXA.Lib.Empty.AlbumHintGm" : "BUXA.Lib.Empty.AlbumHint") : s.collection !== "all" ? `BUXA.Lib.Empty.${s.collection}` : s.canUpload && !searching ? "BUXA.Lib.Empty.Drop" : "BUXA.Lib.Empty.Hint") }
      : null,
    noPictures: !s.folderMode && !tiles.length && folders.length > 0,
    preview: sel ? { src: sel, name: fileName(sel), path: decodeName(sel), fav: s.prefs.favImages.includes(sel), usedBy: usedLabel(s.used?.get(sel)) } : null,
    showPreview: !s.folderMode,
    canUpload: s.canUpload,
    allowNone: s.allowNone,
    pickLabel: L(s.folderMode ? "BUXA.Lib.UseFolder" : "BUXA.Lib.UseImage"),
    canPick: s.folderMode ? true : Boolean(sel),
    limitShown: LIMITS.shown
  };
}
