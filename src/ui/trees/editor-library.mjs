import { cleanRarity } from "../../core/rarity.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import * as E from "../../core/trees/edit.mjs";
import { giveTo } from "../../core/trees/grow.mjs";
import { MAIN_TAB } from "../../core/directory/model.mjs";
import { readCategories, tagsOf, catFits } from "../../core/categories/categories.mjs";
import { buxaRulesOf, isPickable } from "../base/buxa-items.mjs";
import { notices } from "../base/notices.mjs";
import { libraryHtml, TOPS, SUBS } from "./library-view.mjs";
import { esc } from "../../core/html.mjs";

const STORE = "bxf-tree-library";

/**
 * The tree editor's Library (board 62; board 116, owner 2026-12-12): a copy of the Items sidebar (Items · Effects ·
 * Categories, its folders and bottom tabs, the compendiums, search) plus a Node tab of ready nodes per stat.
 * Drag a thing onto empty space → a finished node; onto a node → one more reward of the rank open in the side panel
 * (Shift: a new node beside it, linked from it). Ready nodes: drag them, or click one and click the board (Shift-click
 * keeps placing, Esc stops). Placed nodes stay unlinked (owner 2026-12-12). Drops from Foundry's sidebars work too.
 * Foundry: CompendiumCollection#getIndex({ fields }) (client/documents/collections/compendium-collection.mjs:336;
 * index entries carry `uuid`, :356).
 * deps: { env, share (editor-share: templates), targets() → [{ value: "kind:key:field", label }] }
 */
export function createEditorLibrary({ env, share, targets = () => [] }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const remembered = () => { try { return JSON.parse(env.localStorage?.getItem(STORE) ?? "null") ?? {}; } catch { return {}; } };
  const remember = () => { try { env.localStorage?.setItem(STORE, JSON.stringify({ ...state, open: [...state.open] })); } catch { /* private window: fine */ } };
  // What was remembered is checked: a tab that no longer exists falls back to the default.
  const saved = remembered();
  const state = {
    top: TOPS.includes(saved.top) ? saved.top : "items", sub: SUBS.includes(saved.sub) ? saved.sub : "attribute",
    tab: typeof saved.tab === "string" ? saved.tab : MAIN_TAB, query: typeof saved.query === "string" ? saved.query : "",
    open: new Set(Array.isArray(saved.open) ? saved.open.filter((x) => typeof x === "string").slice(0, 100) : []), lib: saved.lib === true
  };
  let packs = null; // Promise<[{ id, label, things }]> (indexed again each time the Library opens)
  let packList = null;
  let turn = 0; // only the newest draw lands (a slow compendium list must not replace a newer one)
  let apiOf = () => null;
  let placing = null; // { target, name } | { tpl, name } while a clicked ready node waits for a click on the board
  let root = null;

  /** What a Buxa item is, for the library and for a drop; null for a plain item (no Buxa configuration). */
  function thingOf(d) {
    const rules = buxaRulesOf(d);
    if (!rules || !isPickable(d)) return null;
    return { uuid: d.uuid, name: d.name ?? "?", img: d.img ?? "", rarity: cleanRarity(rules.rarity, "common"), kind: rules.kind ?? "item", folder: d._source?.folder ?? d.folder?.id ?? d.folder ?? null, tags: tagsOf(rules) };
  }
  function packThings() {
    packs ??= Promise.all([...(env.game.packs ?? [])].filter((p) => p.documentName === "Item").map((p) => p.getIndex({ fields: ["img", `flags.${MODULE_ID}.item`] })
      .then((ix) => ({ id: p.collection, label: p.metadata?.label ?? p.collection, things: [...ix].map(thingOf).filter(Boolean).map((t) => ({ ...t, folder: null })) }))
      .catch(() => null))).then((x) => (packList = x.filter((p) => p?.things.length)));
    return packs;
  }
  const data = () => ({
    folders: [...(env.game.folders ?? [])].filter((f) => f.type === "Item").map((f) => ({ id: f.id, name: f.name, parent: f._source?.folder ?? null, type: f.type, sort: f.sort ?? 0, color: f.color ?? "", flag: f._source?.flags?.[MODULE_ID]?.directory })),
    things: [...(env.game.items ?? [])].map(thingOf).filter(Boolean),
    packs: packList,
    cats: (() => { try { return readCategories(env.game.settings.get(MODULE_ID, "categories")).list.filter((c) => catFits(c, "items")); } catch { return []; } })(),
    targets: targets(),
    saved: share.list().map((t) => ({ id: t.id, name: t.name, img: t.node.img }))
  });

  /** Draw the Library; bodyOnly keeps the tabs and the search field (typing). Compendiums fill in when indexed. */
  function render(box, bodyOnly = false) {
    const mine = ++turn;
    const draw = () => {
      if (mine !== turn) return;
      if (bodyOnly) box.querySelector("[data-tl-body]")?.replaceWith(htmlEl(libraryHtml(state, data(), { L, F }, true), box));
      else box.innerHTML = libraryHtml(state, data(), { L, F });
    };
    draw();
    if (!packList && state.top !== "node" && state.top !== "categories") packThings().then(() => { bodyOnly = true; draw(); });
  }
  const htmlEl = (html, box) => { const t = box.ownerDocument.createElement("template"); t.innerHTML = html; return t.content.firstElementChild; };

  // --- placing a clicked ready node ---
  function startPlacing(spec) {
    stopPlacing();
    placing = spec;
    const stage = root?.querySelector("[data-te-stage]");
    root?.querySelector(".bxf-te")?.classList.add("is-placing");
    stage?.insertAdjacentHTML("beforeend", `<div class="bxf-te__placing" data-tl-placing>${F("BUXA.TreeEd.Lib.Placing", { name: esc(spec.name || L("BUXA.TreeEd.Lib.Own")) })}</div>`);
  }
  function stopPlacing() {
    placing = null;
    root?.querySelector(".bxf-te")?.classList.remove("is-placing");
    root?.querySelector("[data-tl-placing]")?.remove();
  }
  /** A ready node (or a saved template) at a screen point. → the new node's id, or null (the tree is full). */
  function placeAt(api, x, y, spec) {
    const grid = api.snapOn() ? E.GRID : 0;
    const [wx, wy] = api.worldAt(x, y);
    const node = spec.tpl ? share.place(spec.tpl, E.snap(wx, grid), E.snap(wy, grid))
      : spec.target ? E.nodeFromStat(env.foundry.utils.randomID(12), E.snap(wx, grid), E.snap(wy, grid), spec)
        : E.newNode(env.foundry.utils.randomID(12), E.snap(wx, grid), E.snap(wy, grid));
    const next = node ? E.addNode(api.draft(), node) : null;
    if (!next?.nodes[node.id]) return null;
    api.commit(next);
    api.select([node.id]);
    return node.id;
  }

  /** Bind the Library once (it is redrawn inside the same element) and the board for placing. */
  function wire(box) {
    let typing = null;
    box.addEventListener("click", (e) => {
      const b = e.target.closest("[data-tl-top], [data-tl-tab], [data-tl-sub], [data-tl-fold]");
      const ready = e.target.closest("[data-tl-ready], [data-tl-tpl]");
      if (!b && ready) return startPlacing(ready.dataset.tlTpl ? { tpl: ready.dataset.tlTpl, name: ready.dataset.tlName } : { target: ready.dataset.tlReady, name: ready.dataset.tlName });
      if (!b) return undefined;
      const d = b.dataset;
      if (d.tlTop) state.top = d.tlTop;
      else if (d.tlTab) state.tab = d.tlTab;
      else if (d.tlSub) state.sub = d.tlSub;
      else if (state.open.has(d.tlFold)) state.open.delete(d.tlFold); else state.open.add(d.tlFold);
      remember();
      return render(box, Boolean(d.tlFold));
    });
    box.addEventListener("input", (e) => {
      if (!e.target.matches("[data-tl-find]")) return;
      state.query = e.target.value;
      clearTimeout(typing);
      // Only the list is redrawn: the field keeps the focus, the caret and what is typed meanwhile.
      typing = setTimeout(() => { remember(); render(box, true); }, 200);
    });
    box.addEventListener("dragstart", (e) => {
      const row = e.target.closest(".bxf-tl__row");
      if (!row) return;
      const d = row.dataset;
      const data2 = d.tlTpl ? { type: "BuxaTreeTemplate", id: d.tlTpl } : d.tlReady !== undefined ? { type: "BuxaTreeReady", target: d.tlReady, name: d.tlName } : { type: "Item", uuid: d.tlUuid };
      e.dataTransfer.setData("text/plain", JSON.stringify(data2));
      e.dataTransfer.effectAllowed = "copy";
    });
    const stage = root.querySelector("[data-te-stage]");
    // Capture: the board's own press (select, pan) never sees a placing click.
    stage?.addEventListener("pointerdown", (e) => {
      if (!placing || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const api = apiOf();
      if (api) placeAt(api, e.clientX, e.clientY, placing);
      if (!e.shiftKey) stopPlacing();
    }, true);
    root.addEventListener("keydown", (e) => { if (placing && e.key === "Escape") { e.stopPropagation(); stopPlacing(); } }, true);
  }

  /** Open or close the Library in an editor window. getApi: the editor's api (kept from the first call). */
  function show(el, open = !state.lib, getApi = null) {
    root = el;
    if (getApi) apiOf = getApi;
    state.lib = open;
    remember();
    const box = el.querySelector("[data-te-lib]");
    el.querySelector(".bxf-te")?.classList.toggle("has-lib", open);
    el.querySelector('[data-te="library"]')?.setAttribute("aria-pressed", String(open));
    if (!open) stopPlacing();
    if (!box) return;
    box.hidden = !open;
    if (open && !box.dataset.wired) { box.dataset.wired = "1"; wire(box); }
    if (open) { packs = null; packList = null; render(box); }
  }

  /**
   * A drop on the canvas. api: { draft(), commit(tree, o?), select(ids), snapOn(), hitAt(x, y), worldAt(x, y),
   * rankOf(nodeId), flash(nodeId), showRanks(rank), isAlive(), whenIdle() → Promise | null } → true when it was ours.
   * The item loads first (a compendium can be slow): by then the editor may be closed, the node gone, or a drag going
   * on (a change made in the middle of it would be lost when it ends), so all of that is checked after the wait.
   */
  async function drop(e, api) {
    let d;
    try { d = JSON.parse(e.dataTransfer.getData("text/plain")); } catch { return false; }
    const grid = api.snapOn() ? E.GRID : 0;
    let on = api.hitAt(e.clientX, e.clientY);
    if (d?.type === "BuxaTreeTemplate") { placeAt(api, e.clientX, e.clientY, { tpl: d.id }); return true; }
    if (d?.type === "BuxaTreeReady") {
      // Onto a node: one more stat reward of the rank open in the side panel (Shift: a node of its own).
      if (on && d.target && !e.shiftKey && api.draft().nodes[on]) {
        const rank = Math.max(0, Math.min(api.rankOf(on), api.draft().nodes[on].ranks.length - 1));
        api.commit(giveTo(api.draft(), on, rank, E.statReward(d.target)), { reindex: false });
        api.select([on]);
        api.showRanks(rank);
        api.flash(on);
      } else placeAt(api, e.clientX, e.clientY, { target: d.target, name: d.name });
      return true;
    }
    if (d?.type !== "Item" || !d.uuid) return false;
    const [wx, wy] = api.worldAt(e.clientX, e.clientY);
    const doc = await env.foundry.utils.fromUuid(d.uuid).catch(() => null);
    if (!doc || doc.documentName !== "Item") return true;
    for (let w = api.whenIdle?.(); w; w = api.whenIdle?.()) await w;
    if (api.isAlive && !api.isAlive()) return true;
    const thing = thingOf(doc);
    if (!thing) { notices.warn(L("BUXA.Item.OnlyBuxa")); return true; }
    if (on && !api.draft().nodes[on]) on = null;
    if (on && !e.shiftKey) {
      // One more reward of the rank open in the side panel.
      const rank = api.rankOf(on);
      api.commit(giveTo(api.draft(), on, rank, thing.kind === "dna" ? { kind: "dna", uuid: thing.uuid, mode: "give" } : { kind: E.rewardKindOf(thing.kind), uuid: thing.uuid }), { reindex: false });
      api.select([on]);
      api.showRanks(rank);
      api.flash(on);
      return true;
    }
    const at = on ? [api.draft().nodes[on].x + 88, api.draft().nodes[on].y] : [wx, wy];
    const id = env.foundry.utils.randomID(12);
    let next = E.addNode(api.draft(), E.nodeFromThing(id, E.snap(at[0], grid), E.snap(at[1], grid), thing));
    if (!next.nodes[id]) return true; // the tree is full
    if (on) next = E.connect(next, on, id, "to");
    api.commit(next);
    api.select([id]);
    return true;
  }

  return { show, drop, isOpen: () => state.lib, isPlacing: () => Boolean(placing), putDown: () => { const had = Boolean(placing); stopPlacing(); return had; } };
}
