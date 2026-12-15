import { rarityColorVar } from "../../core/rarity.mjs";
import { indexFolders, viewOf, contentsOf, descendants, searchDocs, MAIN_TAB } from "../../core/directory/model.mjs";
import { readFolderKind, rarityGroups, sortByRarity } from "../../core/directory/folder-kind.mjs";

/** "1 entry" / "N entries". */
const entriesText = (F, n) => F(n === 1 ? "BUXA.Dir.Entry" : "BUXA.Dir.Entries", { n });

/** One document card (R35): picture in its rarity frame, name in rarity colour, rarity · type · level, badge, ×N. */
export function cardOf(d, L, F) {
  // Actors and Scenes bring their own card fields (board 22).
  if (d.card) return { id: d.id, uuid: d.uuid, name: d.name, ...d.card };
  return {
    id: d.id, uuid: d.uuid, name: d.name, img: d.img, thumbStyle: d.thumb ?? "", color: rarityColorVar(d.rarity), nameColor: `var(--bxf-rarity-${d.rarity}-name)`,
    sub: d.line ?? [L(`BUXA.Rarity.${d.rarity}`), d.typeLabel, d.level ? F("BUXA.Dir.Level", { n: d.level }) : ""].filter(Boolean).join(" · "),
    badge: ["magic", "passive", "branch", "form", "dna"].includes(d.kind) ? L(`BUXA.Disc.ItemKind.${d.kind}`) : d.harmful ? L("BUXA.Fx.NatureIs.harmful") : "",
    quantity: d.quantity > 1 ? `×${d.quantity}` : ""
  };
}

/**
 * What the Buxa Items directory draws (M11a; design m5/ItemsDirectory, owner pick A: folders open as panels). Pure.
 * folders: [{ id, name, parent, type, sort, color, flag }]
 * docs:    [{ id, uuid, name, img, folder, sort, rarity, kind, typeLabel, level, quantity, line }]   (this segment only)
 * s:       { tab, sort, query, segment: "items" | "effects", openFolders: [ids] }
 * o:       { type, localize, format, isGM, canCreate }
 */
export function buildDirectoryView(folders, docs, s, o) {
  const { localize: L, format: F } = o;
  const ix = indexFolders(folders, o.type);
  const count = (folderId) => { const d = descendants(ix, docs, folderId); return d.entries.length; };
  const folderRow = (f, { main = false } = {}) => ({
    id: f.id, uuid: f.uuid, name: main ? L("BUXA.Dir.Main") : f.name, main,
    color: main ? "var(--bxf-invalid)" : f.color || "var(--bxf-line-strong)",
    count: entriesText(F, count(f.id)), open: (s.openFolders ?? []).includes(f.id)
  });
  const card = (d) => cardOf(d, L, F);

  const tabs = [{ id: MAIN_TAB, name: L("BUXA.Dir.Main"), main: true }, ...ix.tabs.map((t) => ({ id: t.id, uuid: t.uuid, name: t.name }))]
    .map((t) => ({ ...t, on: t.id === (viewOf(ix, docs, s.tab).tab) }));

  // Search (R35): one flat list of matches anywhere, each with its folder path.
  const hits = searchDocs(docs, s.query ?? "");
  if (hits) {
    const path = (id) => { const out = []; for (let f = ix.byId.get(id), n = 0; f && n < 20; f = ix.byId.get(f.parent), n++) out.unshift(f === ix.main ? L("BUXA.Dir.Main") : f.name); return out.join(" › "); };
    const entries = docs.filter((d) => hits.has(d.id)).map((d) => ({ ...card(d), path: path(d.folder) }));
    return { tabs, searching: true, folders: [], main: null, entries, empty: !entries.length, emptyText: L("BUXA.Dir.NoMatch"), total: F("BUXA.Dir.Found", { n: entries.length }) };
  }

  const v = viewOf(ix, docs, s.tab, { sort: s.sort });
  const entries = v.entries.map(card);
  // A folder that only holds the other segment's documents (items vs effects) is left out; an empty one stays.
  const all = o.allDocs ?? docs;
  const shows = (f) => count(f.id) > 0 || descendants(ix, all, f.id).entries.length === 0;
  const rows = v.folders.filter(shows).map((f) => folderRow(f));
  return {
    tabs, searching: false, tab: v.tab,
    main: v.main ? folderRow(v.main, { main: true }) : null,
    folders: rows, entries,
    empty: !rows.length && !entries.length && !v.main,
    emptyText: L(`BUXA.Dir.Empty.${s.segment}`),
    total: F(`BUXA.Dir.Total.${s.segment}`, { n: docs.length, f: folders.length })
  };
}

/** One open folder panel (design option A). */
export function buildPanelView(folders, docs, folderId, s, o) {
  const { localize: L, format: F } = o;
  const ix = indexFolders(folders, o.type);
  const f = ix.byId.get(folderId);
  if (!f) return null;
  const c = contentsOf(ix, docs, folderId, { sort: s.sort });
  const main = f === ix.main;
  // Owner 2026-12-12: a rarity folder groups what it holds by rarity (or actor kind), then type; "Show all" lists it flat.
  const kind = readFolderKind(f.kindFlag);
  let entries = c.entries.map((d) => cardOf(d, L, F));
  let groups = null;
  let rarity = null;
  if (kind.kind === "rarity") {
    const flat = (s.flat ?? []).includes(folderId);
    rarity = { flat, label: L(flat ? "BUXA.Dir.Rarity.Group" : "BUXA.Dir.Rarity.ShowAll") };
    const sortIn = (list) => contentsOf(ix, list, folderId, { sort: s.sort === "rarity" ? "name" : s.sort }).entries;
    if (flat) entries = sortByRarity(c.entries, kind).map((d) => cardOf(d, L, F));
    else {
      groups = rarityGroups(c.entries, { ...kind, sort: sortIn, closed: new Set(s.closedGroups ?? []), folderId }).map((g) => ({
        ...g, count: String(g.count), types: g.types.map((t) => ({ ...t, entries: t.entries.map((d) => cardOf(d, L, F)) }))
      }));
      entries = [];
    }
  }
  return {
    rarity, groups,
    id: f.id, uuid: f.uuid, name: main ? L("BUXA.Dir.Main") : f.name, main,
    color: main ? "var(--bxf-invalid)" : f.color || "var(--bxf-line-strong)",
    folders: c.folders.map((x) => ({ id: x.id, uuid: x.uuid, name: x.name, color: x.color || "var(--bxf-line-strong)", count: entriesText(F, descendants(ix, docs, x.id).entries.length), open: (s.openFolders ?? []).includes(x.id) })),
    entries,
    count: entriesText(F, descendants(ix, docs, folderId).entries.length),
    empty: !c.folders.length && !c.entries.length, emptyText: L("BUXA.Dir.FolderEmpty"),
    canCreate: o.canCreate === true, sortLabel: o.sortLabel ?? "", sortIcon: o.sortIcon ?? ""
  };
}
