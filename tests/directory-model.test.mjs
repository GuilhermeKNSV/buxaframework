import { describe, it, expect } from "vitest";
import fc from "fast-check";
import {
  roleOf, roleFlag, indexFolders, viewOf, contentsOf, dropFolder, canMoveFolder, planDeleteFolder,
  verifyDocuments, nextTabName, sortEntries, searchDocs, tabOfFolder, MAIN_TAB, folderChoices
} from "../src/core/directory/model.mjs";

const F = (id, o = {}) => ({ id, name: id, parent: null, type: "Item", sort: 0, flag: null, ...o });
const D = (id, folder = null, o = {}) => ({ id, name: id, folder, sort: 0, ...o });

function world() {
  const folders = [
    F("main", { flag: roleFlag("main", "Item"), sort: 5 }),
    F("t1", { name: "1", flag: roleFlag("tab", "Item"), sort: 1 }),
    F("t2", { name: "2", flag: roleFlag("tab", "Item"), sort: 2 }),
    F("weapons", { parent: "t1" }), F("swords", { parent: "weapons" }),
    F("loose")
  ];
  const docs = [D("a", "main"), D("b", "weapons"), D("c", "swords"), D("d", null), D("e", "t1"), D("f", "loose"), D("g", "t2")];
  return { folders, docs, ix: indexFolders(folders, "Item") };
}

describe("directory roles (flag only, versioned)", () => {
  it("reads Main and tabs from the flag, never from the name; other types and versions are ignored", () => {
    expect(roleOf(roleFlag("main", "Item"), "Item")).toBe("main");
    expect(roleOf(roleFlag("main", "Actor"), "Item")).toBeNull();
    expect(roleOf({ role: "main", type: "Item" }, "Item")).toBeNull();
    const ix = indexFolders([F("x", { name: "Main" }), F("m", { flag: roleFlag("main", "Item") })], "Item");
    expect(ix.main.id).toBe("m");
  });
  it("two Mains (two GMs at once): one wins, the other is reported", () => {
    const ix = indexFolders([F("m1", { flag: roleFlag("main", "Item"), sort: 2 }), F("m2", { flag: roleFlag("main", "Item"), sort: 1 })], "Item");
    expect(ix.main.id).toBe("m2");
    expect(ix.extraMains.map((f) => f.id)).toEqual(["m1"]);
  });
});

describe("what a tab shows (R8, R45)", () => {
  it("the Main tab: Main, plus everything not under a custom tab", () => {
    const { ix, docs } = world();
    const v = viewOf(ix, docs, MAIN_TAB);
    expect(v.main.id).toBe("main");
    expect(v.folders.map((f) => f.id)).toEqual(["loose"]);
    expect(v.entries.map((d) => d.id)).toEqual(["d"]);
  });
  it("a custom tab: Main too, then its own folders and entries; an unknown tab falls back to Main", () => {
    const { ix, docs } = world();
    const v = viewOf(ix, docs, "t1");
    expect(v.main.id).toBe("main");
    expect(v.folders.map((f) => f.id)).toEqual(["weapons"]);
    expect(v.entries.map((d) => d.id)).toEqual(["e"]);
    expect(viewOf(ix, docs, "gone").tab).toBe(MAIN_TAB);
    expect(tabOfFolder(ix, "swords")).toBe("t1");
    expect(tabOfFolder(ix, "loose")).toBe(MAIN_TAB);
  });
  it("a folder panel lists what is directly inside it", () => {
    const { ix, docs } = world();
    expect(contentsOf(ix, docs, "weapons")).toMatchObject({ folders: [{ id: "swords" }], entries: [{ id: "b" }] });
  });
});

describe("drops and moves (R9, I3)", () => {
  it("an explicit folder wins; blank space is the tab root, or outside every folder on the Main tab; new documents go to Main", () => {
    const { ix } = world();
    expect(dropFolder(ix, { folderId: "swords", tab: "t2" })).toBe("swords");
    expect(dropFolder(ix, { tab: "t2" })).toBe("t2");
    expect(dropFolder(ix, { tab: MAIN_TAB })).toBeNull();
    expect(dropFolder(ix, { folderId: "gone", tab: "gone" })).toBeNull();
    expect(dropFolder(ix, { tab: MAIN_TAB, create: true })).toBe("main");
  });
  it("Main and tabs never move; no folder goes into itself, a descendant, or another type", () => {
    const { ix } = world();
    expect(canMoveFolder(ix, "main", "t1")).toEqual({ ok: false, reason: "main" });
    expect(canMoveFolder(ix, "t1", "t2")).toEqual({ ok: false, reason: "tab" });
    expect(canMoveFolder(ix, "weapons", "swords")).toEqual({ ok: false, reason: "cycle" });
    expect(canMoveFolder(ix, "weapons", "weapons")).toEqual({ ok: false, reason: "cycle" });
    expect(canMoveFolder(ix, "loose", "swords")).toEqual({ ok: true });
    const mixed = indexFolders([F("a"), F("b", { type: "Actor" })], "Item");
    expect(canMoveFolder(mixed, "a", "b")).toEqual({ ok: false, reason: "type" });
  });
  it("Foundry's depth limit is respected", () => {
    const ix = indexFolders([F("a"), F("b", { parent: "a" }), F("c", { parent: "b" }), F("d", { parent: "c" }), F("x"), F("y", { parent: "x" })], "Item");
    expect(canMoveFolder(ix, "x", "d")).toEqual({ ok: false, reason: "depth" });
    expect(canMoveFolder(ix, "x", "a")).toEqual({ ok: true });
  });
  it("property: no accepted move ever makes a cycle", () => {
    fc.assert(fc.property(fc.array(fc.integer({ min: -1, max: 11 }), { minLength: 12, maxLength: 12 }), fc.array(fc.tuple(fc.integer({ min: 0, max: 11 }), fc.integer({ min: -1, max: 11 })), { maxLength: 30 }), (parents, moves) => {
      // Build a random forest (parents point to lower ids only, so it starts without cycles).
      let folders = parents.map((p, i) => F(`f${i}`, { parent: p >= 0 && p < i ? `f${p}` : null }));
      for (const [who, to] of moves) {
        const ix = indexFolders(folders, "Item");
        const into = to < 0 ? null : `f${to}`;
        if (canMoveFolder(ix, `f${who}`, into, { maxDepth: 99 }).ok) folders = folders.map((f) => (f.id === `f${who}` ? { ...f, parent: into } : f));
      }
      const byId = new Map(folders.map((f) => [f.id, f]));
      for (const f of folders) {
        const seen = new Set();
        for (let p = f; p; p = byId.get(p.parent)) { expect(seen.has(p.id)).toBe(false); seen.add(p.id); }
      }
    }));
  });
});

describe("deleting folders (R5, I4) and verification (R4, I1)", () => {
  it("default: documents go to Main, folders are removed; 'all' deletes documents; Main cannot be deleted", () => {
    const { ix, docs } = world();
    const p = planDeleteFolder(ix, docs, "weapons");
    expect(p).toMatchObject({ ok: true, deleteFolders: ["weapons", "swords"], deleteDocs: [] });
    expect(p.moveDocs).toEqual([{ id: "b", folder: "main" }, { id: "c", folder: "main" }]);
    expect(planDeleteFolder(ix, docs, "weapons", "all").deleteDocs.sort()).toEqual(["b", "c"]);
    expect(planDeleteFolder(ix, docs, "main")).toEqual({ ok: false, reason: "main" });
  });
  it("verification finds missing, duplicated and misfiled documents", () => {
    expect(verifyDocuments(["a", "b"], [D("a", "x"), D("b", null)], ["x"])).toEqual({ ok: true });
    expect(verifyDocuments(["a", "b"], [D("a", "gone"), D("a", null)], ["x"])).toEqual({ ok: false, missing: ["b"], misfiled: ["a"], duplicated: ["a"] });
  });
  it("property: deleting any folder to Main keeps every document exactly once, in an existing folder", () => {
    fc.assert(fc.property(fc.array(fc.integer({ min: -1, max: 7 }), { minLength: 8, maxLength: 8 }), fc.array(fc.integer({ min: -1, max: 7 }), { maxLength: 25 }), fc.integer({ min: 0, max: 7 }), (parents, docFolders, victim) => {
      const folders = [F("main", { flag: roleFlag("main", "Item") }), ...parents.map((p, i) => F(`f${i}`, { parent: p >= 0 && p < i ? `f${p}` : null }))];
      let docs = docFolders.map((f, i) => D(`d${i}`, f < 0 ? null : `f${f}`));
      const ix = indexFolders(folders, "Item");
      const plan = planDeleteFolder(ix, docs, `f${victim}`);
      const moved = new Map(plan.moveDocs.map((m) => [m.id, m.folder]));
      docs = docs.map((d) => (moved.has(d.id) ? { ...d, folder: moved.get(d.id) } : d));
      const left = folders.filter((f) => !plan.deleteFolders.includes(f.id)).map((f) => f.id);
      expect(verifyDocuments(docFolders.map((_, i) => `d${i}`), docs, left)).toEqual({ ok: true });
    }));
  });
});

describe("tabs, sorting, search", () => {
  it("a new tab takes the next free number", () => {
    expect(nextTabName(world().ix)).toBe("3");
    expect(nextTabName(indexFolders([F("t", { name: "2", flag: roleFlag("tab", "Item") })], "Item"))).toBe("1");
  });
  it("sorts by Foundry's order, by name, or by rarity (best first)", () => {
    const list = [D("b", null, { sort: 2, rarity: "common" }), D("a", null, { sort: 3, rarity: "divine" }), D("c", null, { sort: 1, rarity: "rare" })];
    expect(sortEntries(list).map((d) => d.id)).toEqual(["c", "b", "a"]);
    expect(sortEntries(list, "name").map((d) => d.id)).toEqual(["a", "b", "c"]);
    expect(sortEntries(list, "rarity").map((d) => d.id)).toEqual(["a", "c", "b"]);
  });
  it("search matches every word in the name or label, ignoring case and accents", () => {
    const docs = [D("1", null, { name: "Épée de feu", label: "Relic Sword" }), D("2", null, { name: "Rope" })];
    expect([...searchDocs(docs, "epee relic")]).toEqual(["1"]);
    expect(searchDocs(docs, "  ")).toBeNull();
  });
});

import { buildDirectoryView, buildPanelView } from "../src/ui/directory/directory-context.mjs";

describe("Items directory view (board 20 A)", () => {
  const L = (k) => k.split(".").slice(2).join(".");
  const Fm = (k, d) => `${L(k)}${JSON.stringify(d)}`;
  const folders = [F("main", { flag: roleFlag("main", "Item"), sort: -1 }), F("fx", { name: "Buxa Effects" }), F("w", { name: "Weapons" })];
  const items = [D("a", "w", { name: "Sword", rarity: "rare" }), D("b", null, { name: "Rope", rarity: "common", quantity: 3 })];
  const effects = [D("e", "fx", { name: "Burn", rarity: "epic", line: "Timed", harmful: true })];
  const o = { type: "Item", localize: L, format: Fm, isGM: true, allDocs: [...items, ...effects] };
  it("Main first; a folder holding only the other segment is left out; cards carry rarity and amount", () => {
    const v = buildDirectoryView(folders, items, { tab: MAIN_TAB, sort: "manual", query: "", segment: "items", openFolders: ["w"] }, o);
    expect(v.main).toMatchObject({ id: "main", main: true });
    expect(v.folders.map((f) => f.id)).toEqual(["w"]);
    expect(v.folders[0]).toMatchObject({ open: true, count: "Entry{\"n\":1}" });
    expect(v.entries[0]).toMatchObject({ name: "Rope", quantity: "×3", color: "var(--bxf-rarity-common)" });
    const fx = buildDirectoryView(folders, effects, { tab: MAIN_TAB, sort: "manual", query: "", segment: "effects", openFolders: [] }, o);
    expect(fx.folders.map((f) => f.id)).toEqual(["fx"]);
  });
  it("search lists matches anywhere with their folder path", () => {
    const v = buildDirectoryView(folders, items, { tab: MAIN_TAB, sort: "manual", query: "sword", segment: "items", openFolders: [] }, o);
    expect(v).toMatchObject({ searching: true, empty: false });
    expect(v.entries[0]).toMatchObject({ name: "Sword", path: "Weapons" });
  });
  it("a folder panel lists what is inside; a missing folder has no panel", () => {
    expect(buildPanelView(folders, items, "w", { sort: "manual", openFolders: [] }, o).entries.map((e) => e.name)).toEqual(["Sword"]);
    expect(buildPanelView(folders, items, "gone", { sort: "manual" }, o)).toBeNull();
  });
});

import { planDeleteTab } from "../src/core/directory/model.mjs";
describe("deleting a tab (R5)", () => {
  it("keeps its folders and documents: they move to the Main tab; only the tab goes", () => {
    const { ix, docs } = world();
    expect(planDeleteTab(ix, docs, "t1")).toEqual({ ok: true, tab: "t1", moveFolders: ["weapons"], moveDocs: ["e"] });
    expect(planDeleteTab(ix, docs, "main")).toEqual({ ok: false, reason: "missing" });
  });
});

import { actorCard, sceneCard } from "../src/ui/directory/actor-scene-directories.mjs";
describe("actor and scene cards (board 22)", () => {
  it("health shows for the GM and on actors you own; NPCs show no CR (owner 2026-11-14); your character says You", () => {
    const a = { img: "a.png", npc: false, level: 8, hp: { value: 41, max: 64 } };
    expect(actorCard(a, { isGM: false, isOwner: false, typeLabel: "Character" }).hp).toBeNull();
    expect(actorCard(a, { isGM: false, isOwner: true, typeLabel: "Character", mine: true, youLabel: "You" })).toMatchObject({ hp: { text: "41/64", pct: 64 }, badge: "You", sub: "Character · Level 8", round: true });
    expect(actorCard({ img: "", npc: true, cr: 2, hp: { value: 0, max: 0 } }, { isGM: true, typeLabel: "NPC" })).toMatchObject({ hp: null, sub: "NPC" });
  });
  it("scenes: tags for active and navigation, size in squares, background colour when there is no thumbnail", () => {
    const c = sceneCard({ thumb: "", bg: "#223344", active: true, navigation: true, width: 4000, height: 3000, gridSize: 100 }, { activeLabel: "Active", navLabel: "Nav" });
    expect(c).toMatchObject({ wide: true, bg: "#223344", sub: "40 × 30" });
    expect(c.tags.map((t) => t.text)).toEqual(["Active", "Nav"]);
  });
});

import { sortEntries as sortBy, contentsOf as inside, indexFolders as index } from "../src/core/directory/model.mjs";
describe("newest first (owner 2026-11-24)", () => {
  it("puts the most recently made first; unknown times last; ties by name", () => {
    const docs = [{ id: "a", name: "Apple", created: 10 }, { id: "b", name: "Bread", created: 30 }, { id: "c", name: "Cheese" }, { id: "d", name: "Ale", created: 30 }];
    expect(sortBy(docs, "newest").map((d) => d.id)).toEqual(["d", "b", "a", "c"]);
  });
  it("folders in a panel stay by name", () => {
    const ix = index([{ id: "p", name: "Root", parent: null, type: "Item", sort: 0 }, { id: "z", name: "Zeta", parent: "p", type: "Item", sort: 0 }, { id: "y", name: "Alpha", parent: "p", type: "Item", sort: 1 }], "Item");
    expect(inside(ix, [], "p", { sort: "newest" }).folders.map((f) => f.name)).toEqual(["Alpha", "Zeta"]);
  });
});

describe("Move to… folder list (owner 2026-12-05)", () => {
  it("lists Main, then tabs, then the rest, each with its subfolders and their path", () => {
    const { ix } = world();
    expect(folderChoices(ix).map((f) => `${f.path ? `${f.path} / ` : ""}${f.name}`)).toEqual(["main", "1", "1 / weapons", "1 / weapons / swords", "2", "loose"]);
  });
});
