import { rarityColorVar } from "../../core/rarity.mjs";
import { esc } from "../../core/html.mjs";

/**
 * The picker window (board 117 A, owner 2026-12-12: "an item/everything picker with tabs like our image picker, for any
 * place that needs to pick something"). Pure HTML.
 * s:    { tab, folder ("all" | "recent" | folder id | "pack:<id>"), query, picked: [uuid], multi }
 * data: { folders: [{ id, name, parent, sort, type }], things: [{ uuid, name, img, rarity, kind, folder, doc }],
 *         packs: [{ id, label, doc, things }] | null (still looking), recent: [uuid] }
 * A thing's doc is "Item" or "JournalEntry"; its kind (an item's Buxa kind) picks its tab.
 */
export const PICK_TABS = Object.freeze(["items", "skills", "effects", "dna", "journals"]);
/** People are only offered where somebody asks for people (a city); s.tabs says which tabs a picker shows. */
const TAB_KINDS = { items: ["item", "form"], skills: ["magic", "passive", "branch"], effects: ["effect"], dna: ["dna"], journals: ["journal"], people: ["actor"] };
const ROWS = 200;

/** The tab a thing shows on. */
export const pickTabOf = (thing) => Object.keys(TAB_KINDS).find((t) => TAB_KINDS[t].includes(thing.kind)) ?? "items";
/** The folder type a tab browses. */
const docOf = (tab) => ({ journals: "JournalEntry", people: "Actor" })[tab] ?? "Item";

/** The folders of one type in sidebar order, each with its depth and every folder inside it. */
export function folderTree(folders, type) {
  const mine = folders.filter((f) => f.type === type);
  const kids = new Map();
  for (const f of mine) { const p = mine.some((x) => x.id === f.parent) ? f.parent : null; kids.set(p, [...(kids.get(p) ?? []), f]); }
  const out = [];
  const walk = (parent, depth) => {
    for (const f of (kids.get(parent) ?? []).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.name.localeCompare(b.name))) {
      const at = out.length;
      out.push({ ...f, depth, inside: new Set([f.id]) });
      walk(f.id, depth + 1);
      for (const g of out.slice(at + 1)) out[at].inside.add(g.id);
    }
  };
  walk(null, 0);
  return out;
}

/** What the grid shows: the tab's things in the chosen folder (or every match of the search). */
export function pickList(s, data) {
  const q = String(s.query ?? "").trim().toLowerCase();
  const packs = data.packs ?? [];
  const all = [...data.things, ...packs.flatMap((p) => p.things.map((t) => ({ ...t, pack: p.id })))].filter((t) => pickTabOf(t) === s.tab);
  if (q) return all.filter((t) => t.name.toLowerCase().includes(q));
  if (s.folder === "recent") return (data.recent ?? []).map((u) => all.find((t) => t.uuid === u)).filter(Boolean);
  if (s.folder?.startsWith("pack:")) return all.filter((t) => t.pack === s.folder.slice(5));
  if (s.folder && s.folder !== "all") {
    const f = folderTree(data.folders, docOf(s.tab)).find((x) => x.id === s.folder);
    return f ? all.filter((t) => !t.pack && f.inside.has(t.folder)) : [];
  }
  return all.filter((t) => !t.pack);
}

export function pickerHtml(s, data, { L, F }, bodyOnly = false) {
  const list = pickList(s, data);
  const picked = new Set(s.picked ?? []);
  const cards = list.slice(0, ROWS).map((t) => `<button type="button" class="bxf-pk__card${picked.has(t.uuid) ? " is-on" : ""}" data-pk-uuid="${esc(t.uuid)}" data-pk-doc="${esc(t.doc)}" style="--r: ${t.doc === "Item" ? rarityColorVar(t.rarity) : "var(--bxf-line-strong)"}">`
    + `<span class="bxf-pk__img">${t.img ? `<img src="${esc(t.img)}" alt="">` : ""}</span><span class="bxf-pk__nm"><b>${esc(t.name)}</b><small>${esc(t.sub ?? "")}</small></span></button>`).join("");
  const say = !list.length ? `<p class="bxf-pk__say">${esc(L(data.packs === null && s.folder?.startsWith("pack:") ? "BUXA.Picker.Looking" : "BUXA.Picker.None"))}</p>` : "";
  const more = list.length > ROWS ? `<p class="bxf-pk__say">${esc(F("BUXA.Picker.More", { n: list.length - ROWS }))}</p>` : "";
  const tray = s.multi && picked.size ? `<footer class="bxf-pk__tray"><span>${esc(F("BUXA.Picker.Picked", { n: picked.size }))}</span><button type="button" class="bxf-btn bxf-btn--primary" data-pk-done>${esc(L("BUXA.Picker.Choose"))}</button></footer>` : "";
  const body = `<div class="bxf-pk__body" data-pk-body><div class="bxf-pk__grid">${cards}</div>${say}${more}${tray}</div>`;
  if (bodyOnly) return body;
  const tabs = (s.tabs ?? PICK_TABS).map((t) => `<button type="button" class="bxf-pk__tab${s.tab === t ? " is-on" : ""}" role="tab" aria-selected="${s.tab === t}" data-pk-tab="${t}">${esc(L(`BUXA.Picker.Tab.${t}`))}</button>`).join("");
  const row = (id, name, depth = 0) => `<button type="button" class="bxf-pk__fold${s.folder === id ? " is-on" : ""}" data-pk-folder="${esc(id)}" style="--d: ${depth}">${esc(name)}</button>`;
  const doc = docOf(s.tab);
  const side = [row("all", L("BUXA.Picker.All")), row("recent", L("BUXA.Picker.Recent")),
    `<span class="bxf-pk__cap">${esc(L("BUXA.Picker.World"))}</span>`, ...folderTree(data.folders, doc).map((f) => row(f.id, f.name, f.depth)),
    ...((data.packs ?? []).some((p) => p.doc === doc) ? [`<span class="bxf-pk__cap">${esc(L("BUXA.Picker.Packs"))}</span>`] : []),
    ...(data.packs ?? []).filter((p) => p.doc === doc).map((p) => row(`pack:${p.id}`, p.label))].join("");
  return `<nav class="bxf-pk__tabs" role="tablist">${tabs}</nav><div class="bxf-pk__bd"><aside class="bxf-pk__side">${side}</aside>`
    + `<div class="bxf-pk__main"><input type="search" class="bxf-pk__find" data-pk-find value="${esc(s.query)}" placeholder="${esc(L("BUXA.Picker.Find"))}" aria-label="${esc(L("BUXA.Picker.Find"))}">${body}</div></div>`;
}
