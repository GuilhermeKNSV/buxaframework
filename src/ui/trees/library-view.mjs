import { MAIN_TAB, indexFolders, viewOf, contentsOf } from "../../core/directory/model.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";

/**
 * The tree editor's Library (board 116, owner 2026-12-12: "a copy of the Foundry sidebar"). Pure HTML.
 * Top: Items · Effects · Categories · Node. Items / Effects: the Items sidebar's own folders and bottom tabs (Main and the
 * GM's tab folders), compendiums under them; a search lists every match. Categories: one folder per category. Node: ready
 * nodes per stat (Attribute · Resource · Proficiency · Stats) and the saved node templates.
 *
 * s:    { top, tab, sub, query, open: [id] }
 * data: { folders: [{ id, name, parent, sort, color, flag }], things: [{ uuid, name, img, rarity, kind, folder, tags }],
 *         packs: [{ id, label, things }] | null (still looking), cats: [{ id, name, color }],
 *         targets: [{ value: "kind:key:field", label }], saved: [{ id, name, img }] }
 */
export const TOPS = Object.freeze(["items", "effects", "categories", "node"]);
export const SUBS = Object.freeze(["attribute", "resource", "proficiency", "stats", "saved"]);
const ROWS = 200;
const SUB_KIND = { attribute: "attribute", resource: "resource", proficiency: "proficiency", stats: "other" };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Which top tab a thing shows under. */
export const segmentOf = (thing) => (thing.kind === "effect" ? "effects" : "items");

/** The ready nodes of one Node subtab (an attribute's modifier is left out: the value is the ready one). */
export function readyOf(sub, targets = [], saved = []) {
  if (sub === "saved") return saved.map((t) => ({ tpl: t.id, name: t.name, img: t.img ?? "" }));
  const kind = SUB_KIND[sub];
  return targets.filter((t) => typeof t?.value === "string" && t.value.startsWith(`${kind}:`) && !t.value.endsWith(":mod")).map((t) => ({ target: t.value, name: t.label }));
}

export function libraryHtml(s, data, { L, F }, bodyOnly = false) {
  const body = `<div class="bxf-tl__body" data-tl-body>${bodyHtml(s, data, { L, F })}</div>`;
  if (bodyOnly) return body;
  const tops = TOPS.map((id) => `<button type="button" class="bxf-tl__tab${s.top === id ? " is-on" : ""}" role="tab" aria-selected="${s.top === id}" data-tl-top="${id}">${esc(L(`BUXA.TreeEd.Lib.${id}`))}</button>`).join("");
  const subs = s.top === "node" ? `<div class="bxf-tl__subs">${SUBS.map((id) => `<button type="button" class="${s.sub === id ? "is-on" : ""}" aria-pressed="${s.sub === id}" data-tl-sub="${id}">${esc(L(`BUXA.TreeEd.Lib.Sub.${id}`))}</button>`).join("")}</div>` : "";
  const find = `<input type="search" class="bxf-tl__find" data-tl-find value="${esc(s.query)}" placeholder="${esc(L("BUXA.TreeEd.Lib.Find"))}" aria-label="${esc(L("BUXA.TreeEd.Lib.Find"))}">`;
  const ix = indexFolders(data.folders ?? [], "Item");
  const bottom = s.top === "items" || s.top === "effects"
    ? `<nav class="bxf-tl__bottom" role="tablist">${[{ id: MAIN_TAB, name: L("BUXA.Dir.Main") }, ...ix.tabs].map((t) => `<button type="button" class="${tabOn(s, ix) === t.id ? "is-on" : ""}" role="tab" aria-selected="${tabOn(s, ix) === t.id}" data-tl-tab="${esc(t.id)}">${esc(t.name)}</button>`).join("")}</nav>` : "";
  const foot = `<p class="bxf-tl__foot">${esc(L(s.top === "node" ? "BUXA.TreeEd.Lib.FootNode" : "BUXA.TreeEd.Lib.Foot"))}</p>`;
  return `<nav class="bxf-tl__tabs" role="tablist">${tops}</nav>${subs}${find}${body}${foot}${bottom}`;
}

const tabOn = (s, ix) => (s.tab !== MAIN_TAB && ix.tabs.some((t) => t.id === s.tab) ? s.tab : MAIN_TAB);

function bodyHtml(s, data, { L, F }) {
  const q = String(s.query ?? "").trim().toLowerCase();
  const hit = (name) => !q || String(name).toLowerCase().includes(q);
  const open = new Set(s.open ?? []);
  const say = (text) => `<li class="bxf-tl__say">${esc(text)}</li>`;
  let count = 0;
  const thingRow = (t, sub = null) => {
    count += 1;
    if (count > ROWS) return "";
    const line = sub ?? `${L(`BUXA.Disc.ItemKind.${t.kind}`)} · ${L(`BUXA.Rarity.${t.rarity}`)}`;
    return `<li class="bxf-tl__row" draggable="true" data-tl-uuid="${esc(t.uuid)}" style="--c: ${rarityColorVar(t.rarity)}"><span class="bxf-tl__ic">${t.img ? `<img src="${esc(t.img)}" alt="" draggable="false">` : ""}</span><span class="bxf-tl__name"><b>${esc(t.name)}</b><small>${esc(line)}</small></span></li>`;
  };
  const folderRow = (id, name, color, inner, n) => `<li class="bxf-tl__fold${open.has(id) ? " is-open" : ""}"><button type="button" class="bxf-tl__fhead" data-tl-fold="${esc(id)}" aria-expanded="${open.has(id)}" style="--fc: ${esc(color || "var(--bxf-line-strong)")}"><i class="fa-solid fa-folder${open.has(id) ? "-open" : ""}" inert></i><b>${esc(name)}</b><small>${n}</small></button>${open.has(id) ? `<ul class="bxf-tl__in">${inner() || say(L("BUXA.Dir.FolderEmpty"))}</ul>` : ""}</li>`;
  const more = () => (count > ROWS ? say(F("BUXA.TreeEd.Lib.More", { n: count - ROWS })) : "");
  const list = (rows, empty) => `<ul class="bxf-tl__list" data-tl-list>${rows || say(empty)}${more()}</ul>`;

  if (s.top === "node") {
    const ready = readyOf(s.sub, data.targets, data.saved).filter((r) => hit(r.name));
    const rows = ready.map((r) => `<li class="bxf-tl__row is-ready" draggable="true" ${r.tpl ? `data-tl-tpl="${esc(r.tpl)}"` : `data-tl-ready="${esc(r.target)}"`} data-tl-name="${esc(r.name)}"><span class="bxf-tl__ic is-stat">${r.img ? `<img src="${esc(r.img)}" alt="" draggable="false">` : esc([...String(r.name)].slice(0, 3).join("").toUpperCase())}</span><span class="bxf-tl__name"><b>${esc(r.name)}</b><small>${esc(r.tpl ? L("BUXA.TreeEd.Lib.Template") : L("BUXA.TreeEd.Lib.ReadySub"))}</small></span></li>`).join("");
    const own = s.sub === "saved" ? "" : `<li class="bxf-tl__row is-ready is-own" draggable="true" data-tl-ready="" data-tl-name=""><span class="bxf-tl__ic is-stat">+</span><span class="bxf-tl__name"><b>${esc(L("BUXA.TreeEd.Lib.Own"))}</b><small>${esc(L("BUXA.TreeEd.Lib.OwnSub"))}</small></span></li>`;
    return list(rows + own, L(s.sub === "saved" ? "BUXA.TreeEd.NoTemplates" : "BUXA.TreeEd.Lib.None"));
  }

  const world = (data.things ?? []).filter((t) => s.top === "categories" || segmentOf(t) === s.top);
  const packs = data.packs;
  if (s.top === "categories") {
    const rows = (data.cats ?? []).map((c) => {
      const inCat = world.filter((t) => (t.tags ?? []).includes(c.id) && hit(t.name));
      if (q && !inCat.length && !hit(c.name)) return "";
      return folderRow(`cat:${c.id}`, c.name, c.color, () => inCat.map((t) => thingRow(t)).join(""), inCat.length);
    }).join("");
    return list(rows, L("BUXA.Cat.NoneYetDir"));
  }

  // A search: one flat list of matches, the world's and the compendiums'.
  if (q) {
    const fromPacks = (packs ?? []).flatMap((p) => p.things.filter((t) => segmentOf(t) === s.top).map((t) => ({ t, sub: p.label })));
    const rows = [...world.map((t) => ({ t })), ...fromPacks].filter(({ t }) => hit(t.name)).sort((a, b) => a.t.name.localeCompare(b.t.name)).map(({ t, sub }) => thingRow(t, sub ? `${L(`BUXA.Rarity.${t.rarity}`)} · ${sub}` : null)).join("");
    return list(rows + (packs ? "" : say(L("BUXA.TreeEd.Lib.Loading"))), L("BUXA.Dir.NoMatch"));
  }

  const ix = indexFolders(data.folders ?? [], "Item");
  const under = (id) => { let n = 0; const walk = (f) => { n += world.filter((t) => t.folder === f).length; for (const k of ix.kids.get(f) ?? []) walk(k.id); }; walk(id); return n; };
  const folderTree = (f, name = f.name) => folderRow(f.id, name, f.color, () => {
    const c = contentsOf(ix, world, f.id, { sort: "name" });
    return c.folders.map((k) => folderTree(k)).join("") + c.entries.map((t) => thingRow(t)).join("");
  }, under(f.id));
  const v = viewOf(ix, world, tabOn(s, ix), { sort: "name" });
  let rows = (v.main ? folderTree(v.main, L("BUXA.Dir.Main")) : "") + v.folders.map((f) => folderTree(f)).join("") + v.entries.map((t) => thingRow(t)).join("");
  // Compendiums sit under the Main tab, one folder each (only those with Buxa things of this kind).
  if (v.tab === MAIN_TAB) {
    if (!packs) rows += say(L("BUXA.TreeEd.Lib.Loading"));
    else rows += packs.map((p) => { const mine = p.things.filter((t) => segmentOf(t) === s.top); return mine.length ? folderRow(`pack:${p.id}`, p.label, "var(--bxf-accent)", () => mine.map((t) => thingRow(t)).join(""), mine.length) : ""; }).join("");
  }
  return list(rows, L(`BUXA.Dir.Empty.${s.top}`));
}
