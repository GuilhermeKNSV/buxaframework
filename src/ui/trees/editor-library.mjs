import { MODULE_ID } from "../../data/module.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import * as E from "../../core/trees/edit.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const TABS = ["skill", "item", "effect", "template"];
const SOURCES = ["world", "packs", "all"];
const ROWS = 200;
const STORE = "bxf-tree-library";

/**
 * The tree editor's library (board 62, owner pick A): a drawer on the left with the world's and the compendiums'
 * skills, items and effects (and node templates). Drag one onto empty space → a finished node; onto a node → one more
 * reward of the rank open in the side panel (Shift: a new node beside it, linked from it). Drops from Foundry's own
 * Items sidebar or a compendium work the same way.
 * Foundry: CompendiumCollection#getIndex({ fields }) (client/documents/collections/compendium-collection.mjs:336;
 * index entries carry `uuid`, :356).
 * deps: { env, share (editor-share: templates) }
 */
export function createEditorLibrary({ env, share }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const remembered = () => { try { return JSON.parse(env.localStorage?.getItem(STORE) ?? "null") ?? {}; } catch { return {}; } };
  const remember = (v) => { try { env.localStorage?.setItem(STORE, JSON.stringify(v)); } catch { /* private window: fine */ } };
  const state = { tab: "skill", source: "all", query: "", open: false, ...remembered() };
  let packs = null; // Promise<[thing]> (indexed once per session)

  /** What a document or an index entry is, for the library and for a drop. */
  function thingOf(d) {
    const flags = d?._source?.flags ?? d?.flags;
    const rules = readItemRules(flags?.[MODULE_ID]?.item);
    const kind = rules?.kind ?? "item";
    return { uuid: d.uuid, name: d.name ?? "?", img: d.img ?? "", rarity: rules?.rarity ?? "common", kind };
  }
  const tabOf = (kind) => (E.rewardKindOf(kind) === "skill" ? "skill" : kind === "effect" ? "effect" : "item");

  function packThings() {
    packs ??= Promise.all([...(env.game.packs ?? [])].filter((p) => p.documentName === "Item").map((p) => p.getIndex({ fields: ["img", `flags.${MODULE_ID}.item`] }).then((ix) => [...ix].map(thingOf)).catch(() => []))).then((x) => x.flat());
    return packs;
  }

  async function things() {
    if (state.tab === "template") return share.list().map((t) => ({ template: t.id, name: t.name, img: t.node.img, rarity: t.node.rarity, kind: "template" }));
    const world = state.source === "packs" ? [] : [...(env.game.items ?? [])].map(thingOf);
    const fromPacks = state.source === "world" ? [] : await packThings();
    const q = state.query.trim().toLowerCase();
    return [...world, ...fromPacks].filter((t) => tabOf(t.kind) === state.tab && (!q || t.name.toLowerCase().includes(q))).sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Draw the drawer (the list fills in once the compendiums are indexed). */
  async function render(box) {
    box.innerHTML = drawerHtml(state, null, { L, F });
    const list = await things();
    const ul = box.querySelector("[data-tl-list]");
    if (ul) ul.outerHTML = drawerHtml(state, list, { L, F }, true);
  }

  /** Bind the drawer once (it is redrawn inside the same element). */
  function wire(box) {
    let typing = null;
    box.addEventListener("click", (e) => {
      const tab = e.target.closest("[data-tl-tab]");
      const src = e.target.closest("[data-tl-src]");
      if (tab) state.tab = tab.dataset.tlTab;
      else if (src) state.source = src.dataset.tlSrc;
      else return;
      remember(state);
      render(box);
    });
    box.addEventListener("input", (e) => {
      if (!e.target.matches("[data-tl-find]")) return;
      state.query = e.target.value;
      clearTimeout(typing);
      typing = setTimeout(async () => { await render(box); const f = box.querySelector("[data-tl-find]"); f?.focus(); f?.setSelectionRange(f.value.length, f.value.length); }, 200);
    });
    box.addEventListener("dragstart", (e) => {
      const row = e.target.closest(".bxf-tl__row");
      if (!row) return;
      const data = row.dataset.tlTpl ? { type: "BuxaTreeTemplate", id: row.dataset.tlTpl } : { type: "Item", uuid: row.dataset.tlUuid };
      e.dataTransfer.setData("text/plain", JSON.stringify(data));
      e.dataTransfer.effectAllowed = "copy";
    });
  }

  /** Open or close the drawer in an editor window. */
  function show(root, open = !state.open) {
    state.open = open;
    remember(state);
    const box = root.querySelector("[data-te-lib]");
    root.querySelector(".bxf-te")?.classList.toggle("has-lib", open);
    root.querySelector('[data-te="library"]')?.setAttribute("aria-pressed", String(open));
    if (!box) return;
    box.hidden = !open;
    if (open && !box.dataset.wired) { box.dataset.wired = "1"; wire(box); }
    if (open) render(box);
  }

  /**
   * A drop on the canvas. api: { draft(), commit(tree, o?), select(ids), snapOn(), hitAt(x, y), worldAt(x, y),
   * rankOf(nodeId), flash(nodeId), showRanks(rank) } → true when it was ours.
   */
  async function drop(e, api) {
    let data;
    try { data = JSON.parse(e.dataTransfer.getData("text/plain")); } catch { return false; }
    const grid = api.snapOn() ? E.GRID : 0;
    const [wx, wy] = api.worldAt(e.clientX, e.clientY);
    const on = api.hitAt(e.clientX, e.clientY);
    if (data?.type === "BuxaTreeTemplate") {
      const node = share.place(data.id, E.snap(wx, grid), E.snap(wy, grid));
      if (node) { api.commit(E.addNode(api.draft(), node)); api.select([node.id]); }
      return true;
    }
    if (data?.type !== "Item" || !data.uuid) return false;
    const doc = await env.foundry.utils.fromUuid(data.uuid).catch(() => null);
    if (!doc) return true;
    const thing = thingOf(doc);
    if (on && !e.shiftKey) {
      // One more reward of the rank open in the side panel.
      const rank = api.rankOf(on);
      api.commit(E.addThing(api.draft(), on, rank, thing), { reindex: false });
      api.select([on]);
      api.showRanks(rank);
      api.flash(on);
      return true;
    }
    const at = on ? [api.draft().nodes[on].x + 88, api.draft().nodes[on].y] : [wx, wy];
    const id = env.foundry.utils.randomID(12);
    let next = E.addNode(api.draft(), E.nodeFromThing(id, E.snap(at[0], grid), E.snap(at[1], grid), thing));
    if (on) next = E.connect(next, on, id, "to");
    api.commit(next);
    api.select([id]);
    return true;
  }

  return { show, drop, isOpen: () => state.open };
}

/** The drawer's HTML (list = null: still looking; listOnly: just the list). Pure, for the preview too. */
export function drawerHtml(state, list, { L, F }, listOnly = false) {
  const row = (t) => {
    const sub = t.template ? L("BUXA.TreeEd.Lib.Template") : `${L(`BUXA.Disc.ItemKind.${t.kind}`)} · ${L(`BUXA.Rarity.${t.rarity}`)}`;
    return `<li class="bxf-tl__row" draggable="true" ${t.template ? `data-tl-tpl="${esc(t.template)}"` : `data-tl-uuid="${esc(t.uuid)}"`} style="--c: ${rarityColorVar(t.rarity)}"><span class="bxf-tl__ic">${t.img ? `<img src="${esc(t.img)}" alt="" draggable="false">` : ""}</span><span class="bxf-tl__name"><b>${esc(t.name)}</b><small>${esc(sub)}</small></span></li>`;
  };
  const say = (text) => `<li class="bxf-tl__say">${text}</li>`;
  const rows = !list ? say(L("BUXA.TreeEd.Lib.Loading"))
    : list.length ? list.slice(0, ROWS).map(row).join("") + (list.length > ROWS ? say(F("BUXA.TreeEd.Lib.More", { n: list.length - ROWS })) : "")
      : say(L(state.tab === "template" ? "BUXA.TreeEd.NoTemplates" : "BUXA.TreeEd.Lib.None"));
  const ul = `<ul class="bxf-tl__list" data-tl-list>${rows}</ul>`;
  if (listOnly) return ul;
  const tabs = TABS.map((id) => `<button type="button" class="bxf-tl__tab${state.tab === id ? " is-on" : ""}" role="tab" aria-selected="${state.tab === id}" data-tl-tab="${id}">${L(`BUXA.TreeEd.Lib.${id}`)}</button>`).join("");
  const sources = state.tab === "template" ? "" : `<div class="bxf-tl__src">${SOURCES.map((id) => `<button type="button" class="${state.source === id ? "is-on" : ""}" aria-pressed="${state.source === id}" data-tl-src="${id}">${L(`BUXA.TreeEd.Lib.${id}`)}</button>`).join("")}</div>`;
  return `<nav class="bxf-tl__tabs" role="tablist">${tabs}</nav><input type="search" class="bxf-tl__find" data-tl-find value="${esc(state.query)}" placeholder="${L("BUXA.TreeEd.Lib.Find")}" aria-label="${L("BUXA.TreeEd.Lib.Find")}">${sources}${ul}<p class="bxf-tl__foot">${L("BUXA.TreeEd.Lib.Foot")}</p>`;
}
