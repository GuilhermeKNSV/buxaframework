import { describe, it, expect } from "vitest";
import { normalizeImageLibrary, normalizePrefs } from "../src/core/media/library.mjs";
import { readAlbums, addImages, emptyAlbums, addAlbum } from "../src/core/media/albums.mjs";

// cleanPath turns "\" into "/", so "a\..\b" must be refused like "a/../b".
describe("media paths: parent steps written with backslashes", () => {
  it("the library refuses them in home, favourites, last and start", () => {
    expect(normalizeImageLibrary({ home: { source: "data", path: "art\\..\\..\\secret" } }).errors).toContain("home.path: not a usable folder");
    const p = normalizePrefs({
      favImages: ["a\\..\\b.webp", "ok/c.webp"], recent: ["x\\..\\y.png"],
      favFolders: [{ source: "data", path: "a\\..\\b" }],
      last: { source: "data", path: "..\\up" }, start: { source: "data", path: "a\\.." }
    }).value;
    expect(p.favImages).toEqual(["ok/c.webp"]);
    expect(p.recent).toEqual([]);
    expect(p.favFolders).toEqual([]);
    expect(p.last).toBeNull();
    expect(p.start).toBeNull();
  });
  it("albums refuse them too", () => {
    expect(readAlbums({ albums: [{ id: "a", images: ["a\\..\\b.webp", "ok.webp"] }] }).albums[0].images).toEqual(["ok.webp"]);
    const d = addAlbum(emptyAlbums(), { id: "a", name: "A" });
    expect(addImages(d, "a", ["..\\x.webp"]).added).toBe(0);
  });
});
