import { describe, it, expect } from "vitest";
import { readJournal, journalFlag, codexTree, flatRows, linkNames, backlinks, imageEdit, visibleImages } from "../src/core/journal/journal.mjs";
import { roleplayJournal, validateRoleplay } from "../src/core/items/roleplay.mjs";
import { buildRoleplayView } from "../src/ui/apps/roleplay-config.mjs";

describe("journal codex (board 96 A)", () => {
  it("a journal with no flag is a Writing journal", () => {
    expect(readJournal(undefined).type).toBe("writing");
    expect(readJournal(journalFlag("map")).type).toBe("map");
    expect(readJournal({ schemaVersion: 1, type: "x" }).type).toBe("writing");
  });
  it("builds the tree, filters by name, collapses folders", () => {
    const folders = [{ id: "f1", name: "Coast", parent: null }, { id: "f2", name: "Town", parent: "f1" }];
    const entries = [{ id: "a", name: "Port Varren", folder: "f2", type: "writing" }, { id: "b", name: "Coast Map", folder: "f1", type: "map" }, { id: "c", name: "Loose", folder: null, type: "image" }];
    const tree = codexTree(folders, entries);
    expect(flatRows(tree).map((r) => `${r.depth}:${r.name}`)).toEqual(["0:Coast", "1:Town", "2:Port Varren", "1:Coast Map", "0:Loose"]);
    expect(flatRows(tree, new Set(["f1"])).map((r) => r.name)).toEqual(["Coast", "Loose"]);
    expect(flatRows(codexTree(folders, entries, "varren")).map((r) => r.name)).toEqual(["Coast", "Town", "Port Varren"]);
  });
  it("[[Name]] becomes a link; backlinks find who links here", () => {
    const byName = (n) => ({ "port varren": "abc" })[n.toLowerCase()] ?? null;
    expect(linkNames("See [[Port Varren]] and [[port varren|the port]] or [[Nowhere]].", byName)).toBe("See @UUID[JournalEntry.abc]{Port Varren} and @UUID[JournalEntry.abc]{the port} or [[Nowhere]].");
    expect(backlinks("abc", [{ entryId: "x", html: "@UUID[JournalEntry.abc]{P}" }, { entryId: "y", html: "JournalEntry.abcd" }, { entryId: "abc", html: "JournalEntry.abc" }])).toEqual(["x"]);
  });
  it("image journals: add hidden, reveal, move, remove; players see revealed only", () => {
    let imgs = imageEdit([], { kind: "add", id: "a", src: "a.png" });
    imgs = imageEdit(imgs, { kind: "add", id: "b", src: "b.png" });
    expect(visibleImages(imgs, false)).toEqual([]);
    imgs = imageEdit(imgs, { kind: "toggle", id: "b" });
    expect(visibleImages(imgs, false).map((i) => i.id)).toEqual(["b"]);
    expect(imageEdit(imgs, { kind: "move", id: "b", by: -1 }).map((i) => i.id)).toEqual(["b", "a"]);
    expect(imageEdit(imgs, { kind: "remove", id: "a" }).map((i) => i.id)).toEqual(["b"]);
    expect(readJournal({ schemaVersion: 1, type: "image", images: [{ id: "a", src: "x.png", hidden: false }, { id: "bad id", src: "y" }] }).images).toHaveLength(1);
  });
  it("items open a journal (replacing the picture)", () => {
    expect(roleplayJournal({ roleplay: { journal: "JournalEntry.abc" } })).toBe("JournalEntry.abc");
    expect(roleplayJournal({ roleplay: { journal: "" } })).toBeNull();
    const errs = [];
    validateRoleplay({ journal: 5 }, (f) => errs.push(f));
    expect(errs).toEqual(["roleplay.journal"]);
    const v = buildRoleplayView({ roleplay: { journal: "J.1" } }, { L: (k) => k, journals: [{ uuid: "J.1", name: "Ledger", typeLabel: "Writing" }] });
    expect(v.journal.opts.find((o) => o.selected).value).toBe("J.1");
    expect(v.legacy).toBe(false);
  });
});

describe("map journals (board 97)", async () => {
  const { readMap, mapEdit, fogToggle, fogPaint, fogged, mapView, fogSize } = await import("../src/core/journal/map.mjs");
  it("fog starts hidden, the brush reveals and hides", () => {
    let m = fogToggle(readMap({ src: "m.webp" }), true, fogSize(1600, 1000));
    expect(m.fog).toMatchObject({ on: true, cols: 64, rows: 40 });
    expect(fogged(m.fog, 0.5, 0.5)).toBe(true);
    m = { ...m, fog: fogPaint(m.fog, 0.5, 0.5, 2, true) };
    expect(fogged(m.fog, 0.5, 0.5)).toBe(false);
    expect(fogged(m.fog, 0.9, 0.9)).toBe(true);
    m = { ...m, fog: fogPaint(m.fog, 0.5, 0.5, 2, false) };
    expect(fogged(m.fog, 0.5, 0.5)).toBe(true);
    expect(fogToggle(m, false).fog.on).toBe(false);
  });
  it("landmarks start hidden; players see revealed ones outside the fog", () => {
    let m = readMap({ src: "m.webp" });
    m = mapEdit(m, { kind: "add", list: "pins", id: "p1", x: 0.2, y: 0.2 });
    m = mapEdit(m, { kind: "add", list: "pins", id: "p2", x: 0.8, y: 0.8 });
    m = mapEdit(m, { kind: "set", list: "pins", id: "p1", hidden: false, label: "Port", journal: "JournalEntry.a" });
    m = mapEdit(m, { kind: "set", list: "pins", id: "p2", hidden: false });
    m = fogToggle(m, true, { cols: 10, rows: 10 });
    m = { ...m, fog: fogPaint(m.fog, 0.2, 0.2, 1.5, true) };
    expect(mapView(m, false).pins.map((p) => p.id)).toEqual(["p1"]);
    expect(mapView(m, true).pins).toHaveLength(2);
    m = mapEdit(m, { kind: "move", list: "pins", id: "p1", x: 2, y: -1 });
    expect(m.pins[0]).toMatchObject({ x: 1, y: 0, label: "Port", journal: "JournalEntry.a" });
    expect(mapEdit(m, { kind: "party", x: 0.4, y: 0.6 }).party).toEqual({ x: 0.4, y: 0.6 });
    expect(mapEdit(m, { kind: "remove", list: "pins", id: "p2" }).pins).toHaveLength(1);
  });
});

describe("tournament journals (board 97)", async () => {
  const { seed, rounds, champion, setWinner, toggleSlot, toggleMatch, sideHidden, sizeFor, readBracket } = await import("../src/core/journal/bracket.mjs");
  it("seeds a power-of-two bracket; byes go through by themselves and never meet", () => {
    expect([sizeFor(2), sizeFor(5), sizeFor(8), sizeFor(9)]).toEqual([2, 8, 8, 16]);
    const b = seed(["a", "b", "c", "d", "e"]);
    expect(b.slots).toEqual(["a", "e", "b", null, "c", null, "d", null]);
    const r0 = rounds(b)[0];
    expect(r0.map((m) => m.winner)).toEqual([null, 0, 0, 0]);
    expect(rounds(b)[1][1].sides.map((s) => s.uuid)).toEqual(["c", "d"]);
  });
  it("winners move on; changing an early result clears the later ones; the champion appears", () => {
    let b = seed(["a", "b", "c", "d"]);
    b = setWinner(b, "0:0", 1);
    b = setWinner(b, "0:1", 0);
    expect(rounds(b)[1][0].sides.map((s) => s.uuid)).toEqual(["c", "b"]);
    b = setWinner(b, "1:0", 1);
    expect(champion(b)).toBe("b");
    b = setWinner(b, "0:0", 0);
    expect(champion(b)).toBeNull();
    expect(b.winners["1:0"]).toBeUndefined();
    expect(setWinner(b, "0:0", 0).winners["0:0"]).toBeUndefined();
  });
  it("hides participants and matches from players", () => {
    let b = seed(["a", "b", "c", "d"]);
    b = toggleSlot(b, 0);
    const m = rounds(b)[0][0];
    expect(sideHidden(b, m, m.sides[0])).toBe(true);
    expect(sideHidden(b, m, m.sides[1])).toBe(false);
    b = toggleMatch(b, "0:1");
    const m2 = rounds(b)[0][1];
    expect(sideHidden(b, m2, m2.sides[1])).toBe(true);
    expect(readBracket({ slots: ["a", "b", "c"] }).slots).toHaveLength(4);
  });
});
