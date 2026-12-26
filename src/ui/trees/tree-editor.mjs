import { enhanceTextBoxes } from "../base/text-tools.mjs";
import { addPickButtons } from "../base/doc-picker.mjs";
import { TEMPLATE_ROOT, MODULE_ID } from "../../data/module.mjs";
import { readEconomy, activeCurrencies } from "../../core/economy/economy.mjs";
import * as E from "../../core/trees/edit.mjs";
import * as B from "../../core/trees/build.mjs";
import { nodeColor, readTree } from "../../core/trees/tree.mjs";
import { notices } from "../base/notices.mjs";
import { createTreeCanvas } from "./tree-canvas.mjs";
import { paintMini } from "./canvas-mini.mjs";
import { createTreeSay } from "./node-say.mjs";
import { inspectorView, shownRank } from "./editor-inspector.mjs";
import { createEditorShare } from "./editor-share.mjs";
import { closeMenu } from "./editor-menu.mjs";
import { createEditorMenus } from "./editor-context.mjs";
import { createEditorLibrary } from "./editor-library.mjs";
import { createPanelInput } from "./editor-panel.mjs";
import { createEditorPointer } from "./editor-pointer.mjs";
import { createEditorTools, TOOLS } from "./editor-tools.mjs";
import { createGiveFinder } from "./editor-give.mjs";
import { createDraftStore } from "./editor-draft.mjs";
import { createEditorStrip } from "./editor-strip.mjs";
import { createEditorRules } from "./editor-rules.mjs";
import { createEditorPeople } from "./editor-people.mjs";
import { createEditorTry } from "./editor-try.mjs";
import { previewChipHtml, lostAskHtml } from "./tree-html.mjs";

const HISTORY = 80;
const TABS = ["build", "rules", "people", "history"];

/**
 * The skill tree window (board 134 A, owner 2026-12-26): one window for everything about a tree. Build (the board, the
 * dock, the side panel) · Points and rules · Characters · History. Build and Points and rules edit a draft (undo, redo,
 * kept on this computer until saved); Characters and History act on the saved tree at once.
 * Each part is its own file and gets this window as `ed`: editor-pointer (mouse), editor-tools (dock, keys, find),
 * editor-panel + editor-inspector (side panel), editor-rules, editor-people, editor-try, editor-strip.
 * deps: { env, trees (services/trees), targets(), abilities(), classes(), giveTable(id) }
 */
export function createTreeEditorClass({ api }, BuxaAppMixin, { env, trees, targets = () => [], abilities = () => [], classes = () => [], giveTable = null }) {
  const { ApplicationV2, HandlebarsApplicationMixin } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const newId = () => env.foundry.utils.randomID(12);
  const info = (uuid) => { try { const d = env.foundry.utils.fromUuidSync?.(uuid); return d ? { name: d.name, img: d.img } : null; } catch { return null; } };
  const coins = () => activeCurrencies(readEconomy(env.game.settings.get(MODULE_ID, "economy"))).map((c) => ({ id: c.id, name: c.name }));
  const quests = () => (env.game.journal?.contents ?? []).filter((j) => j.flags?.[MODULE_ID]?.journal?.type === "quest").map((j) => ({ uuid: j.uuid, name: j.name }));
  const say = createTreeSay({ L, F, info, treeName: (id) => trees.get(id)?.tree.name ?? null, curName: (id) => coins().find((c) => c.id === id)?.name ?? null });
  const share = createEditorShare({ env, newId });
  const drafts = createDraftStore({ env });
  const library = createEditorLibrary({ env, share, targets });
  const others = (id) => trees.list().filter((t) => t.id !== id).map((t) => ({ id: t.id, name: t.tree.name }));
  const menus = createEditorMenus({ env, trees, share, newId });
  const tools = createEditorTools({ env, trees, share, library, menus, newId, say });
  const strip = createEditorStrip({ env, trees, say });
  const rules = createEditorRules({ env, info, coins, quests });
  const people = createEditorPeople({ env, trees, giveTable });
  const trial = createEditorTry({ env, say });
  const ask = (title, content) => env.foundry.applications.api.DialogV2.confirm({ window: { title }, classes: ["bxf", "bxf-dialog"], content, rejectClose: false }).catch(() => false);

  class TreeEditor extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-tree-editor"],
      window: { icon: "fa-solid fa-diagram-project", resizable: true },
      position: { width: 1320, height: 820 }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/trees/editor.hbs` } };

    static open(treeId, tab = null) {
      const id = `bxf-tree-editor-${treeId}`;
      // Already open: bring it forward. A second render would replace the board under the draft.
      const open = env.foundry.applications.instances.get(id);
      if (open?.rendered) { if (open.minimized) open.maximize(); open.bringToFront(); if (tab) open.go(tab); return open; }
      return (open ?? new TreeEditor({ id, treeId, tab })).render({ force: true });
    }

    draft = null;
    sel = { nodes: [], group: null, link: null, text: null };
    rankAt = 0;
    tab = "build";
    held = "select"; // the dock's tool in hand
    linkMode = "to";
    snapOn = true;
    past = [];
    future = [];
    dirty = false;
    trying = null; // { level, prog } while Try it runs
    who = { picked: null, table: false, query: "" }; // the Characters tab
    previewAs = null;
    canvas = null;
    op = null;
    menuLine = null;
    idlers = [];
    drawn = new Map(); // box → { turn, key }
    give = createGiveFinder({ env, treesOf: () => others(this.options.treeId), currencies: coins });
    panel = createPanelInput({ env, share, newId, abilities, give: this.give });
    pointer = createEditorPointer(this, { newId, menus });

    get title() { return this.draft?.name ?? trees.get(this.options.treeId)?.tree.name ?? L("BUXA.Tree.Title"); }
    get treeId() { return this.options.treeId; }
    get saved() { return trees.get(this.options.treeId)?.tree ?? null; }
    get board() { return this.element.querySelector(".bxf-te__main"); }
    get stage() { return this.element.querySelector("[data-te-stage]"); }
    part(name) { return this.element?.querySelector(`[data-te-${name}]`) ?? null; }

    async _prepareContext() {
      return { tabs: TABS.map((id) => ({ id, label: L(`BUXA.TreeEd.Page.${id}`) })), tools: TOOLS.map((t) => ({ ...t, label: L(`BUXA.TreeEd.Dock.${t.id}`) })) };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender?.(context, options);
      const saved = this.saved;
      if (!saved) { notices.warn(L("BUXA.Tree.Gone")); return this.close(); }
      this.draft = structuredClone(saved);
      this.canvas = createTreeCanvas(this.stage, {
        editing: true, say,
        reduced: () => env.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true,
        onPointerDown: (e, id, at) => this.pointer.down(e, id, at),
        onClick: (id) => { if (id && this.trying) trial.learn(this, id); else if (id && this.tab === "people") people.rank(this, id, true); },
        onContext: (e, id, at) => { if (this.trying) { if (id) trial.unlearn(this, id); } else if (this.tab === "people") { if (id) people.rank(this, id, false); } else this.pointer.context(e, id, at); },
        onDouble: (_e, id, at) => { if (!id && this.tab === "build" && !this.trying) this.addAt(at[0], at[1]); },
        // A menu stays where it opened: zooming or moving the view closes it.
        onView: () => { closeMenu(); this.mini(); },
        decorate: (ctx, g) => { if (this.tab === "people") people.faces(this, ctx, g); else if (!this.trying) this.pointer.decorate(ctx, g); }
      });
      this.#restore(saved);
      this.#wire();
      this.#watch();
      this.go(this.options.tab ?? "build");
      this.fit();
      this.focusBoard(); // Ctrl+S, Ctrl+F and typing work at once
    }

    /** Changes that were never saved come back (they are kept on this computer). */
    #restore(saved) {
      const kept = drafts.load(this.treeId);
      if (!kept) return;
      const back = E.savedOver(kept, saved);
      if (JSON.stringify(back) === JSON.stringify(readTree(saved))) return drafts.drop(this.treeId);
      this.past = [this.draft];
      this.draft = back;
      this.dirty = true;
      notices.info(L("BUXA.TreeEd.DraftBack"));
    }

    // --- drawing --------------------------------------------------------------------------------------------------
    states() {
      if (this.trying) return trial.view(this).states;
      if (this.tab === "people") return people.states(this);
      // Preview as a character (board 60 D): the draft drawn with that character's progress, needs and points.
      const who = this.previewAs ? env.game.actors.get(this.previewAs) : null;
      if (who) return trees.view(this.treeId, who, this.draft)?.states ?? {};
      const out = {};
      for (const n of Object.values(this.draft.nodes)) out[n.id] = { state: "learned", rank: n.ranks.length, max: n.ranks.length };
      return out;
    }

    paint(reindex = false) {
      if (!this.canvas) return;
      const build = this.tab === "build" && !this.trying;
      const tree = this.tab === "people" ? this.saved ?? this.draft : this.draft;
      this.canvas.set({ tree, states: this.states(), look: tree.look });
      if (reindex) this.canvas.reindex();
      this.canvas.select(build ? this.sel.nodes : [], build ? this.sel.text : null);
      this.mini();
    }
    mini() {
      const tree = this.tab === "people" ? this.saved ?? this.draft : this.draft;
      paintMini(this.part("mini"), { nodes: Object.values(tree.nodes).map((n) => ({ x: n.x, y: n.y, color: nodeColor(n, tree.color) })), canvas: this.canvas, host: this.stage });
    }

    /** The top bar: which tab, what can be undone, whether there is something to save. */
    head() {
      const root = this.element.querySelector(".bxf-te");
      root.dataset.tab = this.tab;
      root.classList.toggle("is-trying", Boolean(this.trying));
      for (const b of root.querySelectorAll("[data-te-tab]")) { const on = b.dataset.teTab === this.tab; b.classList.toggle("is-on", on); b.setAttribute("aria-selected", String(on)); }
      const status = this.part("status");
      status.textContent = this.dirty ? L("BUXA.TreeEd.Unsaved") : "";
      const set = (what, off) => { const b = root.querySelector(`[data-te="${what}"]`); if (b) b.disabled = off; };
      set("undo", !this.past.length); set("redo", !this.future.length); set("save", !this.dirty);
      root.querySelector('[data-te="discard"]').hidden = !this.dirty;
      root.querySelector('[data-te="try"]').setAttribute("aria-pressed", String(Boolean(this.trying)));
      for (const b of root.querySelectorAll("[data-te-dock] [aria-pressed]")) if (b.dataset.te !== "library" && b.dataset.te !== "find") b.setAttribute("aria-pressed", String(b.dataset.te === this.held));
      const chip = this.part("as");
      const who = this.previewAs && this.tab === "build" ? env.game.actors.get(this.previewAs) : null;
      chip.hidden = !who;
      chip.innerHTML = who ? previewChipHtml(who, { L, F }) : "";
    }

    /** Draw a template into one of the window's boxes; the newest wins, the focus and what was typed stay. */
    async draw(box, file, view, key = "") {
      if (!box) return;
      const was = this.drawn.get(box) ?? { turn: 0, key: null };
      const now = { turn: was.turn + 1, key };
      this.drawn.set(box, now);
      const html = await env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/trees/${file}.hbs`, view);
      if (this.drawn.get(box) !== now || !box.isConnected) return;
      const f = box.ownerDocument.activeElement;
      const mine = f && box.contains(f) && !f.matches("[data-rich]");
      const at = mine ? Object.entries(f.dataset).map(([k, v]) => `[data-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="${env.CSS.escape(v)}"]`).join("") : "";
      const typed = mine && f.matches("[data-ins-type], [type=search]") ? f.value : null;
      const top = box.scrollTop;
      box.innerHTML = html;
      enhanceTextBoxes(box);
      addPickButtons(box);
      box.scrollTop = was.key === key ? top : 0;
      const next = this.focusOn ? box.querySelector(this.focusOn) : at ? box.querySelector(at) : null;
      if (next) {
        next.focus({ preventScroll: true });
        if (this.focusOn) { next.select?.(); this.focusOn = null; }
        if (typed !== null) { next.value = typed; next.setSelectionRange?.(typed.length, typed.length); }
      }
    }

    /** The side panel: the picked thing, or Try it. */
    inspector() {
      const box = this.part("ins");
      if (!box || !this.draft || this.tab !== "build") return null;
      if (this.trying) return this.draw(box, "try", trial.panel(this), "try");
      const view = inspectorView(this.draft, this.sel, this.rankAt, {
        localize: L, format: F, info, quests: quests(), currencies: coins(), trees: others(this.treeId), targets: targets(), abilities: abilities(), classes: classes(),
        nodesOf: (tid) => Object.values(trees.get(tid)?.tree.nodes ?? {}).map((x) => ({ id: x.id, label: x.label || x.id }))
      });
      return this.draw(box, "inspector", view, `${this.sel.nodes.join()}|${this.sel.group}|${this.sel.link}|${this.sel.text}`);
    }
    /** What the open tab shows, and the strip. */
    refresh() {
      if (!this.rendered || !this.draft) return;
      this.head();
      if (this.tab === "build") this.inspector();
      if (this.tab === "rules") this.draw(this.part("page"), "rules", rules.view(this), "rules");
      if (this.tab === "people" || this.tab === "history") people.draw(this);
      strip.draw(this);
    }

    go(tab) {
      if (!TABS.includes(tab)) return;
      closeMenu();
      this.trying = null;
      this.tab = tab;
      this.part("page").hidden = tab === "build" || (tab === "people" && !this.who.table);
      this.part("people").hidden = tab !== "people";
      this.canvas.edit(tab === "build");
      this.paint(true);
      this.refresh();
    }
    /** Try it: learn and refund on the draft with points of your own making; nothing is written anywhere. */
    tryIt(on = !this.trying) {
      if (this.tab !== "build") this.go("build");
      this.trying = on ? trial.start(this) : null;
      this.hold("select");
      this.canvas.edit(!on);
      this.paint();
      this.refresh();
    }

    // --- changes and history --------------------------------------------------------------------------------------
    #changed(reindex) {
      const { nodes, groups, links, texts } = this.draft;
      this.loreOf = null;
      this.dirty = JSON.stringify(this.draft) !== JSON.stringify(this.saved); // undone back to what is saved: nothing to save
      this.sel = {
        nodes: this.sel.nodes.filter((id) => nodes[id]), group: groups.some((g) => g.id === this.sel.group) ? this.sel.group : null,
        link: links[this.sel.link] ? this.sel.link : null, text: texts.some((t) => t.id === this.sel.text) ? this.sel.text : null
      };
      this.paint(reindex);
      this.refresh();
      this.#keep();
    }
    #push(list) { list.push(this.draft); if (list.length > HISTORY) list.shift(); }
    #keep() { clearTimeout(this.keeping); this.keeping = setTimeout(() => { if (this.dirty) drafts.keep(this.treeId, this.draft); else drafts.drop(this.treeId); }, 400); }

    commit(next, { reindex = true } = {}) {
      if (!next || next === this.draft) return;
      this.#push(this.past);
      this.future = [];
      this.draft = next;
      this.#changed(reindex);
    }
    undo(back = true) {
      const from = back ? this.past : this.future;
      if (!from.length || this.op) return; // not mid-drag: the drag's start snapshot would land after the undo
      this.#push(back ? this.future : this.past);
      this.draft = from.pop();
      this.#changed(true);
    }
    select(nodes, { group = null, link = null, text = null } = {}) {
      // Only nodes that exist (an add refused by a full tree must not leave a phantom selection behind).
      this.sel = { nodes: nodes.filter((id) => this.draft.nodes[id]), group, link: this.draft.links[link] ? link : null, text };
      this.rankAt = 0;
      this.canvas.select(this.sel.nodes, text);
      this.inspector();
    }
    node() { return this.sel.nodes.length === 1 ? this.sel.nodes[0] : null; }
    /** New nodes that are part of `tree`: one step to undo, picked at once. */
    placed(tree, ids) { this.commit(tree); this.select(ids); }

    fit() { this.canvas.fit(56, undefined, this.tab === "build" && !this.trying ? 44 : 0); }
    snap(v) { return E.snap(v, this.snapOn ? E.GRID : 0); }
    center() { const v = this.canvas.view; return [this.snap(v.x), this.snap(v.y)]; }
    addAt(x, y, o = {}) {
      const id = newId();
      const first = !Object.keys(this.draft.nodes).length;
      this.placed(E.addNode(this.draft, E.newNode(id, this.snap(x), this.snap(y), { ...o, start: first })), [id]);
    }
    addGroup(box) {
      const id = newId();
      this.commit(E.addGroup(this.draft, { id, ...box, color: this.draft.color, name: L("BUXA.TreeEd.NewGroup") }));
      this.focusOn = '[data-ins="groupName"]';
      this.select([], { group: id });
    }
    addText(at) {
      const id = newId();
      this.commit(B.addText(this.draft, { id, x: this.snap(at[0]), y: this.snap(at[1]), text: L("BUXA.TreeEd.NewText") }), { reindex: false });
      this.focusOn = '[data-ins="text"]';
      this.select([], { text: id });
    }
    hold(tool) { this.held = tool; this.canvas.cursor(tool === "select" ? "default" : "crosshair"); this.head(); }
    focusBoard() { this.stage.focus({ preventScroll: true }); }
    /** Escape: one step back before the window closes. */
    stepBack() { return Boolean(this.canvas) && tools.back(this); }
    tool(what, b) { return tools.run(this, what, b); }

    /** What the menus and the Library may do to this window. */
    api() {
      return {
        treeId: this.treeId, draft: () => this.draft, commit: (t, o) => this.commit(t, o), select: (ids, o) => this.select(ids, o),
        addAt: (x, y, o) => this.addAt(x, y, o), addText: (at) => this.addText(at), tool: (name, b) => this.tool(name, b), previewAs: () => this.previewAs, snapOn: () => this.snapOn,
        setPreview: (id) => { this.previewAs = id; this.head(); this.paint(); }, picked: () => this.sel.nodes, linkMode: () => this.linkMode, setLinkMode: (m) => { this.linkMode = m; },
        // Board 62: drops from the library (and Foundry's own sidebars).
        hitAt: (x, y) => this.canvas.hitAt(x, y), worldAt: (x, y) => this.canvas.worldAt(x, y), flash: (id) => this.canvas.celebrate(id),
        rankOf: (id) => (this.node() === id ? shownRank(this.draft, this.sel, this.rankAt) : 0), showRanks: (rank) => { this.rankAt = rank; this.inspector(); },
        isAlive: () => this.rendered, whenIdle: () => (this.op ? new Promise((r) => this.idlers.push(r)) : null)
      };
    }

    // --- input ----------------------------------------------------------------------------------------------------
    #wire() {
      const root = this.element;
      const stage = this.stage;
      const ins = this.part("ins");
      stage.addEventListener("dragover", (e) => { if (this.tab === "build" && !this.trying) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } });
      stage.addEventListener("drop", (e) => { e.preventDefault(); if (this.tab === "build" && !this.trying) library.drop(e, this.api()); });
      library.show(root, library.isOpen(), () => this.api());
      root.addEventListener("click", (e) => {
        const tab = e.target.closest("[data-te-tab]");
        if (tab) return this.go(tab.dataset.teTab);
        const b = e.target.closest("[data-te]");
        return b ? this.tool(b.dataset.te, b) : null;
      });
      root.addEventListener("keydown", (e) => { if (!e.target.closest(".bxf-tm")) tools.key(this, e); });
      // No key pressed in this window reaches Foundry's map shortcuts (Space pauses the game, Delete deletes tokens,
      // Ctrl+Z undoes on the map...). Escape still closes the window, Tab still moves the focus.
      const guard = (e) => { if (e.key !== "Escape" && e.key !== "Tab") e.stopPropagation(); };
      root.addEventListener("keydown", guard);
      root.addEventListener("keyup", guard);
      this.part("tpls").addEventListener("click", (e) => tools.template(this, e));
      this.part("find").addEventListener("input", (e) => tools.find(this, e.target.value));
      // The side panel. `ed` is this window, with the rank the panel really shows.
      const self = this;
      const ed = new Proxy(this, {
        get: (_t, k) => { if (k === "rankAt") return shownRank(self.draft, self.sel, self.rankAt); const v = self[k]; return typeof v === "function" ? v.bind(self) : v; },
        set: (_t, k, v) => { self[k] = v; return true; }
      });
      const typing = () => ins.querySelector("[data-ins-type]");
      ins.addEventListener("pointerdown", (e) => { if (e.target.closest("[data-ins-hit]")) e.preventDefault(); });
      ins.addEventListener("click", (e) => {
        if (this.trying) return trial.click(this, e);
        if (e.target.matches("[data-ins-type]")) return this.give.draw(e.target);
        if (e.target.closest("[data-ins-hit]") && typing()) typing().value = "";
        return this.panel.click(ed, e);
      });
      ins.addEventListener("change", (e) => (this.trying ? trial.change(this, e) : this.panel.change(ed, e)));
      ins.addEventListener("focusout", (e) => { if (e.target.matches("[data-ins-type]")) this.give.close(e.target); });
      ins.addEventListener("keydown", (e) => { if (e.target.matches("[data-ins-type]")) this.give.key(ed, e); });
      ins.addEventListener("input", (e) => {
        if (e.target.matches("[data-ins-type]")) return this.give.draw(e.target);
        // Lore: every edit is kept at once, one undo step per node, without redrawing the panel under the cursor.
        const id = this.node();
        if (e.target.dataset.ins !== "lore" || !id || !this.draft.nodes[id]) return null;
        if (this.loreOf !== id) { this.#push(this.past); this.future = []; this.loreOf = id; }
        this.draft = E.patchNode(this.draft, id, { lore: e.target.value.slice(0, 4000) });
        this.dirty = true;
        this.head();
        return this.#keep();
      });
      ins.addEventListener("dragover", (e) => { if (!this.trying && e.target.closest("[data-ins-drop], [data-ins-gives]")) e.preventDefault(); });
      ins.addEventListener("drop", (e) => (this.trying ? null : this.panel.drop(ed, e)));
      // The pages.
      const page = this.part("page");
      for (const box of [page, this.part("people")]) {
        box.addEventListener("click", (e) => (this.tab === "rules" ? rules.click(this, e) : people.click(this, e)));
        box.addEventListener("contextmenu", (e) => people.context(this, e));
        box.addEventListener("input", (e) => people.input(this, e));
      }
      page.addEventListener("change", (e) => (this.tab === "rules" ? rules.change(this, e) : null));
      page.addEventListener("dragover", (e) => { if (e.target.closest("[data-tc-drop]")) e.preventDefault(); });
      page.addEventListener("drop", (e) => (this.tab === "rules" ? rules.drop(this, e) : null));
    }

    /** What others do while the window is open: characters spend points, the tree is changed elsewhere. */
    #watch() {
      let soon = null;
      const later = () => { clearTimeout(soon); soon = setTimeout(() => {
        if (!this.rendered) return;
        const saved = this.saved;
        if (!saved) { this.dirty = false; return void this.close({ force: true }); }
        if (!this.dirty && !this.op && JSON.stringify(saved) !== JSON.stringify(this.draft)) { this.draft = structuredClone(saved); this.future = []; this.select(this.sel.nodes); this.paint(true); this.refresh(); }
        else if (this.tab !== "build") { this.paint(); if (this.tab !== "rules") this.refresh(); }
      }, 80); };
      const mine = (doc) => { if (doc.id === trees.get(this.treeId)?.doc.id || !trees.get(this.treeId)) later(); };
      const on = { updateJournalEntry: mine, deleteJournalEntry: mine, updateActor: later, createActor: later, deleteActor: later };
      this.hooks = Object.entries(on).map(([k, fn]) => [k, env.Hooks.on(k, fn)]);
    }

    // --- saving ---------------------------------------------------------------------------------------------------
    async save() {
      if (!this.dirty) return null;
      const clean = readTree(this.draft);
      if (!clean) return notices.warn(L("BUXA.TreeEd.SaveFailed"));
      // Nodes someone learned are going away: refund them, or keep their points spent.
      const lost = trees.orphans(this.treeId, clean);
      let refundLost = false;
      if (lost.length) {
        const choice = await env.foundry.applications.api.DialogV2.wait({
          window: { title: L("BUXA.TreeEd.LostTitle") }, classes: ["bxf", "bxf-dialog"], rejectClose: false, content: lostAskHtml(lost, F),
          buttons: [{ action: "refund", label: L("BUXA.TreeEd.LostRefund"), default: true }, { action: "keep", label: L("BUXA.TreeEd.LostKeep") }, { action: "cancel", label: L("BUXA.Common.Cancel") }]
        }).catch(() => "cancel");
        if (!choice || choice === "cancel") return null;
        refundLost = choice === "refund";
      }
      const r = await trees.edit(this.treeId, (cur) => E.savedOver(clean, cur), "tree-editor");
      if (r?.ok === false) return notices.warn(L("BUXA.TreeEd.SaveFailed"));
      if (refundLost) await trees.refundRemoved(this.treeId);
      this.draft = structuredClone(this.saved ?? clean);
      this.#settled();
      notices.info(F("BUXA.TreeEd.SavedNote", { name: clean.name }));
      return true;
    }
    /** Nothing left to save. */
    #settled() { clearTimeout(this.keeping); this.dirty = false; drafts.drop(this.treeId); this.updateTitle(); this.refresh(); }
    updateTitle() { const t = this.element.querySelector(".window-title"); if (t) t.textContent = this.title; }
    /** Back to the saved tree in one click, and still undoable (Ctrl+Z brings the changes back). */
    discard() {
      const saved = this.saved;
      if (!this.dirty || !saved) return;
      this.#push(this.past);
      this.future = [];
      this.draft = structuredClone(saved);
      this.select([]);
      this.paint(true);
      this.#settled();
    }
    ask(title, content) { return ask(title, content); }

    /** Closing never asks: the draft is kept and is there next time. */
    async close(options) {
      clearTimeout(this.keeping);
      if (this.dirty && this.draft) drafts.keep(this.treeId, this.draft);
      closeMenu();
      return super.close(options);
    }
    _onClose(options) {
      for (const [k, id] of this.hooks ?? []) env.Hooks.off(k, id);
      this.canvas?.destroy();
      this.canvas = null;
      super._onClose?.(options);
    }
  }
  return TreeEditor;
}
