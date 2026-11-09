import { describe, it, expect } from "vitest";
import {
  fileName, isImagePath, parentOf, folderOf, crumbs, normalizeImageLibrary, normalizePrefs, toggleImageFavorite,
  toggleFolderFavorite, isFolderFavorite, pushRecent, openingFolder, usedImages, usedLabel, visibleFiles, scanFolder, moveIndex, LIMITS
} from "../src/core/media/library.mjs";

describe("image library paths", () => {
  it("names, images, parents, crumbs", () => {
    expect(fileName("icons/weapons/My%20Sword.webp")).toBe("My Sword.webp");
    expect(isImagePath("a/b.WEBP")).toBe(true);
    expect(isImagePath("a/b.mp3")).toBe(false);
    expect(parentOf("a/b/c")).toBe("a/b");
    expect(folderOf("a/b/c.png")).toBe("a/b");
    expect(folderOf("a/b")).toBe("a/b");
    expect(crumbs("assets/My%20Art", "User data")).toEqual([
      { label: "User data", path: "" }, { label: "assets", path: "assets" }, { label: "My Art", path: "assets/My%20Art" }
    ]);
  });
});

describe("settings", () => {
  it("home folder is validated", () => {
    expect(normalizeImageLibrary({ home: { source: "public", path: "/icons/" } }).value.home).toEqual({ source: "public", path: "icons" });
    expect(normalizeImageLibrary({ home: { source: "s9", path: "x" } }).errors).toHaveLength(1);
    expect(normalizeImageLibrary({ home: { source: "data", path: "../etc" } }).errors).toHaveLength(1);
  });
  it("prefs drop bad entries and duplicates, never refuse", () => {
    const { value, errors } = normalizePrefs({ favImages: ["a.png", "a.png", 5, "<x>.png"], favFolders: [{ source: "data", path: "x" }, { source: "data", path: "x/" }, { source: "zz", path: "y" }], tile: "xl", last: { source: "public", path: "icons" } });
    expect(errors).toEqual([]);
    expect(value.favImages).toEqual(["a.png"]);
    expect(value.favFolders).toEqual([{ source: "data", path: "x" }]);
    expect(value.tile).toBe("m");
    expect(value.last).toEqual({ source: "public", path: "icons" });
  });
  it("favorites toggle, recent keeps the newest first and is capped", () => {
    let p = normalizePrefs({}).value;
    p = toggleImageFavorite(p, "a.png");
    expect(p.favImages).toEqual(["a.png"]);
    expect(toggleImageFavorite(p, "a.png").favImages).toEqual([]);
    p = toggleFolderFavorite(p, "data", "art");
    expect(isFolderFavorite(p, "data", "art")).toBe(true);
    expect(isFolderFavorite(toggleFolderFavorite(p, "data", "art"), "data", "art")).toBe(false);
    for (let i = 0; i < 50; i++) p = pushRecent(p, `r${i}.png`);
    p = pushRecent(p, "r10.png");
    expect(p.recent[0]).toBe("r10.png");
    expect(p.recent).toHaveLength(LIMITS.recent);
    expect(new Set(p.recent).size).toBe(p.recent.length);
  });
});

describe("where it opens", () => {
  const home = { source: "data", path: "assets" };
  it("your always-open folder, else the picture's folder, else the last folder, else home", () => {
    const p = normalizePrefs({ start: { source: "data", path: "Icon/" }, last: { source: "public", path: "icons" } }).value;
    expect(p.start).toEqual({ source: "data", path: "Icon" });
    expect(openingFolder(p, "icons/svg/a.svg", home)).toEqual({ source: "data", path: "Icon" });
    const q = { ...p, start: null };
    expect(openingFolder(q, "icons/svg/a.svg", home)).toEqual({ source: "public", path: "icons/svg" });
    expect(openingFolder(q, "", home)).toEqual({ source: "public", path: "icons" });
    expect(openingFolder({ ...q, last: null }, "", home)).toEqual(home);
  });
});

describe("what the grid shows", () => {
  const prefs = { ...normalizePrefs({}).value, favImages: ["f/star.png"], recent: ["r/last.png"] };
  const used = usedImages([{ label: "Sword", paths: ["w/sword.png"] }, { label: "Bob", paths: ["w/sword.png", "p/bob.png"] }]);
  it("folder files, search words, collections", () => {
    const files = ["w/Long%20Sword.png", "w/axe.png", "w/readme.txt"];
    expect(visibleFiles({ files })).toEqual(["w/Long%20Sword.png", "w/axe.png"]);
    expect(visibleFiles({ files, query: "long sw" })).toEqual(["w/Long%20Sword.png"]);
    expect(visibleFiles({ files, collection: "favorites", prefs })).toEqual(["f/star.png"]);
    expect(visibleFiles({ files, collection: "recent", prefs })).toEqual(["r/last.png"]);
    expect(visibleFiles({ files, collection: "used", used })).toEqual(["p/bob.png", "w/sword.png"]);
  });
  it("in use labels", () => {
    expect(usedLabel(used.get("w/sword.png"))).toBe("Sword, Bob");
    const many = usedImages(["a", "b", "c", "d", "e"].map((label) => ({ label, paths: ["x.png"] })));
    expect(usedLabel(many.get("x.png"))).toBe("a, b, c +2");
  });
});

describe("search across subfolders", () => {
  const tree = { "": { dirs: ["a", "b"], files: ["top.png"] }, a: { dirs: ["a/c"], files: ["a/1.png", "a/x.txt"] }, b: { dirs: [], files: ["b/2.webp"] }, "a/c": { dirs: [], files: ["a/c/3.jpg"] } };
  const browse = async (t) => { if (!tree[t]) throw new Error("no"); return tree[t]; };
  it("walks every folder", async () => {
    const steps = [];
    const r = await scanFolder(browse, "", { onProgress: (s) => steps.push(s) });
    expect(r.images.sort()).toEqual(["a/1.png", "a/c/3.jpg", "b/2.webp", "top.png"]);
    expect(r.partial).toBe(false);
    expect(steps.at(-1)).toMatchObject({ folders: 4, images: 4 });
  });
  it("stops at the folder limit and when aborted; skips unreadable folders", async () => {
    expect((await scanFolder(browse, "", { maxFolders: 2 })).partial).toBe(true);
    const ctl = { aborted: true };
    expect((await scanFolder(browse, "", { signal: ctl })).aborted).toBe(true);
    expect((await scanFolder(browse, "missing")).images).toEqual([]);
  });
});

describe("keyboard", () => {
  it("moves by tile and row, clamped", () => {
    expect(moveIndex(-1, "ArrowRight", 10, 4)).toBe(0);
    expect(moveIndex(2, "ArrowDown", 10, 4)).toBe(6);
    expect(moveIndex(8, "ArrowDown", 10, 4)).toBe(9);
    expect(moveIndex(1, "ArrowUp", 10, 4)).toBe(0);
    expect(moveIndex(3, "End", 10, 4)).toBe(9);
    expect(moveIndex(3, "a", 10, 4)).toBe(3);
  });
});
