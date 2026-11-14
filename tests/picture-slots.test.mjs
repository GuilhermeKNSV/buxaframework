import { describe, it, expect } from "vitest";
import { fillSlots, swapSlots } from "../src/ui/base/picture-slots.mjs";
import { applyLook, readLooks } from "../src/core/looks/looks.mjs";
import { openingFolder } from "../src/core/media/library.mjs";

describe("picture slots (owner 2026-11-14)", () => {
  it("several picked pictures fill the slots in screen order", () => {
    expect(fillSlots(["token", "art", "show"], ["a.png", "b.png", "c.png"])).toEqual({ token: "a.png", art: "b.png", show: "c.png" });
    expect(fillSlots(["token", "art", "show"], ["a.png", "b.png"])).toEqual({ token: "a.png", art: "b.png" });
  });
  it("dragging one slot onto another swaps them; an empty slot swaps too", () => {
    expect(swapSlots({ token: "t", art: "a", show: "" }, "token", "art")).toEqual({ token: "a", art: "t", show: "" });
    expect(swapSlots({ token: "t", art: "a", show: "" }, "show", "token")).toEqual({ token: "", art: "a", show: "t" });
    expect(swapSlots({ token: "t" }, "token", "token")).toEqual({ token: "t" });
  });
  it("a look takes several pictures in one change, cleaned like single ones", () => {
    let f = applyLook(undefined, { type: "add", id: "a", name: "A", token: "t.webp" }).looks;
    f = applyLook(f, { type: "pictures", id: "a", value: { token: "x.webp", art: "y.webp", show: "https://bad/z.png", name: "nope" } }).looks;
    expect(readLooks(f).cards[0]).toMatchObject({ token: "x.webp", art: "y.webp", show: "", name: "A" });
    expect(applyLook(f, { type: "pictures", id: "zz", value: {} }).ok).toBe(false);
  });
  it("the library can open in the folder used last instead of the picture's own folder", () => {
    const prefs = { last: { source: "data", path: "art/bosses" } };
    const home = { source: "data", path: "" };
    expect(openingFolder(prefs, "tokens/x.webp", home)).toEqual({ source: "data", path: "tokens" });
    expect(openingFolder(prefs, "tokens/x.webp", home, { last: true })).toEqual({ source: "data", path: "art/bosses" });
    expect(openingFolder({ ...prefs, start: { source: "data", path: "pinned" } }, "x/y.webp", home, { last: true })).toEqual({ source: "data", path: "pinned" });
  });
});
