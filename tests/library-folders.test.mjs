import { describe, it, expect } from "vitest";
import {
  readAlbums, addAlbum, renameAlbum, colorAlbum, moveAlbum, deleteAlbum, addImages, removeImages, albumRows, moveTargets, ancestorsOf, ALBUM_COLORS
} from "../src/core/media/albums.mjs";
import { folderTiles, folderName, normalizePrefs, defaultPrefs } from "../src/core/media/library.mjs";
import { buildLibraryView } from "../src/ui/apps/image-library-context.mjs";

describe("albums (board 66 C + E)", () => {
  it("reads safely: bad entries dropped, lost parents and loops go to the top", () => {
    const d = readAlbums({ albums: [
      { id: "a", name: "  Loot ", color: "nope", images: ["icons/a.webp", "icons/a.webp", "../x.png", 3] },
      { id: "a", name: "dup" }, { name: "no id" },
      { id: "b", parent: "gone" }, { id: "c", parent: "d" }, { id: "d", parent: "c" }
    ] });
    expect(d.albums.map((a) => a.id)).toEqual(["a", "b", "c", "d"]);
    expect(d.albums[0]).toMatchObject({ name: "Loot", color: ALBUM_COLORS[0], images: ["icons/a.webp"] });
    expect(d.albums[1].parent).toBeNull();
    expect(d.albums.filter((a) => a.parent).length).toBeLessThanOrEqual(1);
  });

  it("adds, renames, colours, nests and moves without loops", () => {
    let d = readAlbums(null);
    d = addAlbum(d, { id: "a", name: "Campaign" });
    d = addAlbum(d, { id: "b", name: "Bosses", parent: "a" });
    d = addAlbum(d, { id: "c", name: "Act I", parent: "b" });
    expect(d.albums[1].color).not.toBe(d.albums[0].color);
    expect(ancestorsOf(d, "c")).toEqual(["b", "a"]);
    expect(moveAlbum(d, "a", "c")).toBe(d);
    expect(moveAlbum(d, "c", null).albums.find((x) => x.id === "c").parent).toBeNull();
    expect(renameAlbum(d, "a", "  ").albums[0].name).toBe("Campaign");
    expect(renameAlbum(d, "a", "Campaign 2").albums[0].name).toBe("Campaign 2");
    expect(colorAlbum(d, "a", "#123456").albums[0].color).toBe("#123456");
    expect(moveTargets(d, "b").map((t) => t.id)).toEqual(["a"]);
  });

  it("deleting moves its albums up; pictures are added once and removed", () => {
    let d = addAlbum(addAlbum(addAlbum(readAlbums(null), { id: "a", name: "A" }), { id: "b", name: "B", parent: "a" }), { id: "c", name: "C", parent: "b" });
    d = deleteAlbum(d, "b");
    expect(d.albums.map((x) => [x.id, x.parent])).toEqual([["a", null], ["c", "a"]]);
    const r = addImages(d, "a", ["icons/x.webp", "icons/x.webp", "icons/y.webp"]);
    expect(r.added).toBe(2);
    expect(addImages(r.data, "a", ["icons/x.webp"]).added).toBe(0);
    expect(removeImages(r.data, "a", ["icons/x.webp"]).albums[0].images).toEqual(["icons/y.webp"]);
  });

  it("tree rows: name order, open parents, the current album's parents open", () => {
    let d = readAlbums(null);
    for (const [id, name, parent] of [["a", "Zeta", null], ["b", "Alpha", null], ["c", "Inner", "a"]]) d = addAlbum(d, { id, name, parent });
    expect(albumRows(d).map((r) => r.name)).toEqual(["Alpha", "Zeta"]);
    expect(albumRows(d, { current: "c" }).map((r) => [r.name, r.depth, r.on])).toEqual([["Alpha", 0, false], ["Zeta", 0, false], ["Inner", 1, true]]);
  });
});

describe("folders (board 66 A)", () => {
  it("tiles peek at 4 of their own pictures and count them; unknown folders wait", () => {
    const l = new Map([["a/b", { dirs: ["a/b/c"], files: ["a/b/1.webp", "a/b/2.png", "a/b/x.txt", "a/b/3.jpg", "a/b/4.png", "a/b/5.png"] }]]);
    const t = folderTiles(["a/b", "a/My%20Art"], (p) => l.get(p));
    expect(t[0]).toMatchObject({ name: "b", count: 5, folders: 1 });
    expect(t[0].peek.length).toBe(4);
    expect(t[1]).toMatchObject({ name: "My Art", count: null, peek: [] });
  });

  it("new folder names are cleaned", () => {
    expect(folderName("  Boss / Art: v2 ")).toBe("Boss Art v2");
    expect(folderName("...")).toBe("");
    expect(folderName("..hidden..")).toBe("hidden");
  });

  it("the subfolders switch is a saved choice, off by default", () => {
    expect(defaultPrefs().subfolders).toBe(false);
    expect(normalizePrefs({ subfolders: true }).value.subfolders).toBe(true);
    expect(normalizePrefs({ subfolders: "yes" }).value.subfolders).toBe(false);
  });
});

describe("library view (board 66)", () => {
  const L = (k) => k.split(".").pop();
  const F = (k, d) => `${L(k)}:${Object.values(d ?? {}).join(",")}`;
  const listings = new Map([["data:", { dirs: ["art"], files: [] }], ["data:art", { dirs: ["art/swords"], files: ["art/a.webp"] }], ["data:art/swords", { dirs: [], files: ["art/swords/1.webp", "art/swords/2.webp"] }]]);
  const base = { source: "data", path: "art", query: "", collection: "all", selected: null, shown: 50, scan: { images: ["art/a.webp", "art/swords/1.webp", "art/swords/2.webp"] }, prefs: defaultPrefs(), used: new Map(), home: { source: "data", path: "" }, listings, expanded: new Set(), folderMode: false, isGM: true, canWrite: true, canUpload: true, title: "Lib", back: [], forward: [] };

  it("a folder: subfolder tiles, then only its own pictures; the switch brings subfolders' back", () => {
    const v = buildLibraryView(base, { localize: L, format: F });
    expect(v.folders.map((f) => f.name)).toEqual(["swords"]);
    expect(v.tiles.map((t) => t.path)).toEqual(["art/a.webp"]);
    expect(v.canNewFolderTile).toBe(true);
    const deep = buildLibraryView({ ...base, prefs: { ...defaultPrefs(), subfolders: true } }, { localize: L, format: F });
    expect(deep.tiles.length).toBe(3);
  });

  it("searching hides folder tiles and looks inside subfolders", () => {
    const v = buildLibraryView({ ...base, query: "1" }, { localize: L, format: F });
    expect(v.folders).toEqual([]);
    expect(v.tiles.map((t) => t.path)).toEqual(["art/swords/1.webp"]);
  });

  it("an album: its pictures, its path, no folder tiles; back and forward follow history", () => {
    const albums = readAlbums({ albums: [{ id: "x", name: "Loot", images: ["icons/z.webp"] }] });
    const v = buildLibraryView({ ...base, album: "x", albums, back: [{ source: "data", path: "", album: null }] }, { localize: L, format: F });
    expect(v.inAlbum).toBe(true);
    expect(v.tiles.map((t) => t.path)).toEqual(["icons/z.webp"]);
    expect(v.folders).toEqual([]);
    expect(v.crumbs.map((c) => c.label)).toEqual(["Albums", "Loot"]);
    expect(v.canBack).toBe(true);
    expect(v.canForward).toBe(false);
    expect(v.albums[0]).toMatchObject({ name: "Loot", on: true, count: 1 });
  });

  it("players see albums only when there are some, and cannot edit them", () => {
    const none = buildLibraryView({ ...base, isGM: false }, { localize: L, format: F });
    expect(none.showAlbums).toBe(false);
    const some = buildLibraryView({ ...base, isGM: false, albums: readAlbums({ albums: [{ id: "x", name: "Loot" }] }) }, { localize: L, format: F });
    expect(some.showAlbums).toBe(true);
    expect(some.canEditAlbums).toBe(false);
  });
});
