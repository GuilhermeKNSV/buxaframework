import { describe, it, expect } from "vitest";
import { readButton, buttonEdit, buttonShows, buttonRefusal, buttonText } from "../src/core/scene/buttons.mjs";

describe("map buttons (board 105)", () => {
  it("starts as a storage marker that always shows, for everyone, at the pickup distance", () => {
    expect(readButton(undefined)).toMatchObject({ does: "storage", looks: "marker", shows: "always", near: 10, use: "all", reach: null, target: "" });
    expect(readButton({ schemaVersion: 9, does: "board" }).does).toBe("storage");
  });

  it("keeps only safe values", () => {
    const b = readButton({ schemaVersion: 1, does: "picture", target: "javascript:alert(1)", icon: "<x>", near: 9999, text: "x".repeat(60) });
    expect(b.target).toBe("");
    expect(b.icon).toBe("");
    expect(b.near).toBe(500);
    expect(b.text.length).toBe(40);
    expect(readButton({ schemaVersion: 1, does: "journal", target: "bad id!" }).target).toBe("");
  });

  it("edits one field; changing what it does clears the old target", () => {
    let b = buttonEdit(undefined, "does", "journal");
    b = buttonEdit(b, "target", "abc123");
    expect(b).toMatchObject({ does: "journal", target: "abc123" });
    expect(buttonEdit(b, "does", "picture").target).toBe("");
    expect(buttonEdit(b, "reach", "").reach).toBe(null);
    expect(buttonEdit(b, "near", "30").near).toBe(30);
    b = buttonEdit(b, "storageItem", "Item.x");
    expect(b.storage).toEqual({ item: "Item.x", record: "" });
    expect(buttonEdit(b, "storageRecord", "r1").storage).toEqual({ item: "Item.x", record: "r1" });
  });

  it("shows always, near, or on hover; GM-only buttons are hidden from players; the GM sees all", () => {
    const near = readButton({ schemaVersion: 1, shows: "near", near: 10 });
    expect(buttonShows(near, { nearest: 15 })).toBe(false);
    expect(buttonShows(near, { nearest: 5 })).toBe(true);
    expect(buttonShows(readButton({ schemaVersion: 1, shows: "hover" }), { hover: true })).toBe(true);
    expect(buttonShows(readButton({ schemaVersion: 1, use: "gm" }), {})).toBe(false);
    expect(buttonShows(readButton({ schemaVersion: 1, use: "gm" }), { isGM: true })).toBe(true);
  });

  it("refuses when not set up, too far, or GM only", () => {
    const store = readButton({ schemaVersion: 1, storage: { item: "Item.x", record: "r1" } });
    expect(buttonRefusal(readButton(undefined), { nearest: 0 })).toBe("not-ready");
    expect(buttonRefusal(store, { nearest: 3, pickup: 5 })).toBe(null);
    expect(buttonRefusal(store, { nearest: 8, pickup: 5 })).toBe("too-far");
    expect(buttonRefusal(readButton({ schemaVersion: 1, does: "board", target: "j1", reach: 30 }), { nearest: 20 })).toBe(null);
    expect(buttonRefusal(readButton({ schemaVersion: 1, use: "gm" }), {})).toBe("gm-only");
    expect(buttonRefusal(readButton(undefined), { isGM: true })).toBe(null);
  });

  it("says its own text, else the zone's name", () => {
    expect(buttonText(readButton({ schemaVersion: 1, text: "Old chest" }), "Button 1")).toBe("Old chest");
    expect(buttonText(readButton(undefined), "Button 1")).toBe("Button 1");
  });
});

import { readSceneButtons, addSceneButton, editSceneButton, removeSceneButton, buttonFromZone, onButton, buttonCentre } from "../src/core/scene/buttons.mjs";

describe("scene buttons (owner 2026-12-02: objects on the map)", () => {
  it("adds an unlocked button centred on the point, renames, moves, locks and removes it", () => {
    let list = readSceneButtons(undefined);
    let { flag } = addSceneButton(list, { id: "b1", name: "Old chest", at: { x: 500, y: 300 } });
    list = readSceneButtons(flag);
    expect(list[0]).toMatchObject({ id: "b1", name: "Old chest", x: 450, y: 250, w: 100, h: 100, locked: false, does: "storage" });
    list = readSceneButtons(editSceneButton(list, "b1", "name", "  Sea chest "));
    expect(list[0].name).toBe("Sea chest");
    list = readSceneButtons(editSceneButton(list, "b1", "move", { x: 10, y: 20, w: 300 }));
    expect(list[0]).toMatchObject({ x: 10, y: 20, w: 300, h: 100 });
    list = readSceneButtons(editSceneButton(list, "b1", "locked", true));
    expect(list[0].locked).toBe(true);
    list = readSceneButtons(editSceneButton(list, "b1", "does", "journal"));
    expect(list[0]).toMatchObject({ does: "journal", name: "Sea chest", x: 10, locked: true });
    expect(onButton(list[0], { x: 100, y: 50 })).toBe(true);
    expect(onButton(list[0], { x: 400, y: 50 })).toBe(false);
    expect(buttonCentre(list[0])).toEqual({ x: 160, y: 70 });
    expect(readSceneButtons(removeSceneButton(list, "b1"))).toEqual([]);
  });

  it("turns an old button zone into a locked scene button with its settings", () => {
    const b = buttonFromZone("z1", "Notice", { x: 5, y: 6, width: 70, height: 80 }, { schemaVersion: 1, does: "board", target: "j1" });
    expect(b).toMatchObject({ id: "z1", name: "Notice", x: 5, y: 6, w: 70, h: 80, locked: true, does: "board", target: "j1" });
  });
});
