import { enhanceTextBoxes } from "../base/text-tools.mjs"; import { addPickButtons } from "../base/doc-picker.mjs"; import { TEMPLATE_ROOT, MODULE_ID } from "../../data/module.mjs"; import { readEconomy, activeCurrencies } from "../../core/economy/economy.mjs";
import { createTreeCanvas } from "./tree-canvas.mjs";
import { inspectorView, shownRank } from "./editor-inspector.mjs";
import * as E from "../../core/trees/edit.mjs";
import { readTree, treeProblems, SIZE_PX } from "../../core/trees/tree.mjs";
import { notices } from "../base/notices.mjs";
import { createEditorShare } from "./editor-share.mjs";
import { openMenu, closeMenu } from "./editor-menu.mjs";
import { createEditorMenus } from "./editor-context.mjs";
import { createEditorLibrary } from "./editor-library.mjs";
import { createPanelInput } from "./editor-panel.mjs"; import { previewChipHtml, importAskHtml, lostAskHtml } from "./tree-html.mjs";

const HISTORY = 60;

/**
 * Tree editor (board 59, phase 3; owner 2026-11-14). The tree is edited as a draft on the same canvas players see
 * (with a grid); nothing is saved until Save. Undo / redo, copy / paste, box select, rings and chains for big trees.
 * Canvas (board 61): click a node to select (Shift adds), drag to move, drag its gold dot onto another node to link
 * (the line type picked in the toolbar), drag on empty space to box-select (Shift adds), right / middle / Space + drag
 * to move the view, right-click a node, a line or empty space for its menu, double-click empty space for a node, drag
 * a group's name to move it or its corner to resize it. Side panel input: editor-panel.mjs.
 * deps: { env, trees (services/trees), targets() → [{ value, label }] (stat rewards) }
 */

export function createTreeEditorClass({ api }, BuxaAppMixin, { env, trees, targets = () => [], abilities = () => [], classes = () => [], openAssign = null }) {
  const { ApplicationV2, HandlebarsApplicationMixin } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const newId = () => env.foundry.utils.randomID(12);
  // Board 60 E: templates, one clipboard for every editor window, .json export / import.
  const share = createEditorShare({ env, newId });
  const menus = createEditorMenus({ env, trees, share, newId, openAssign });
  const library = createEditorLibrary({ env, share, targets });
  const panel = createPanelInput({ env, share, newId, abilities });
  const info = (uuid) => { try { const d = env.foundry.utils.fromUuidSync?.(uuid); return d ? { name: d.name, img: d.img } : null; } catch { return null; } };

  class TreeEditor extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-tree-editor"],
      window: { icon: "fa-solid fa-diagram-project", resizable: true },
      position: { width: 1240, height: 780 }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/trees/editor.hbs` } };

    static open(treeId) {
      const id = `bxf-tree-editor-${treeId}`;
      // Already open: bring it forward. A second render would replace the canvas and the side panel under the draft.
      const open = env.foundry.applications.instances.get(id);
      if (open?.rendered) { if (open.minimized) open.maximize(); open.bringToFront(); return open; }
      return (open ?? new TreeEditor({ id, treeId })).render({ force: true });
    }

    draft = null;
    sel = { nodes: [], group: null, link: null };
    tab = "node";
    rankAt = 0;
    snapOn = true;
    past = [];
    future = [];
    dirty = false;
    clip = null;
    canvas = null;
    op = null;
    idlers = [];

    get title() { return F("BUXA.TreeEd.Title", { name: this.draft?.name ?? trees.get(this.options.treeId)?.tree.name ?? "" }); }

    async _onFirstRender(context, options) {
      await super._onFirstRender?.(context, options);
      this.draft = structuredClone(trees.get(this.options.treeId)?.tree ?? null);
      if (!this.draft) { notices.warn(L("BUXA.Tree.Gone")); return this.close(); }
      const stage = this.element.querySelector("[data-te-stage]");
      this.canvas = createTreeCanvas(stage, {
        editing: true,
        onPointerDown: (e, id, at) => this.#down(e, id, at),
        onClick: (id) => { if (!id && !this.op && !this.linkClick) this.#select([], null); this.linkClick = false; },
        onContext: (e, id, at) => this.#context(e, id, at),
        onDouble: (_e, id, at) => { if (!id) this.#addAt(at[0], at[1]); },
        // A menu stays where it opened: zooming or moving the view closes it.
        onView: () => closeMenu(),
        decorate: (ctx, g) => this.#decorate(ctx, g)
      });
      this.#paint(true);
      this.canvas.fit();
      this.#wire();
      this.#inspector();
    }

    // --- drawing --------------------------------------------------------------------------------------------------
    #states() {
      // Preview as a character (board 60 D): the draft drawn with that character's progress, needs and points.
      const who = this.previewAs ? env.game.actors.get(this.previewAs) : null;
      if (who) return trees.view(this.options.treeId, who, this.draft)?.states ?? {};
      const out = {};
      for (const n of Object.values(this.draft.nodes)) out[n.id] = { state: "learned", rank: n.ranks.length, max: n.ranks.length };
      return out;
    }

    /** "Previewing as Aria ✕" beside More (board 61: Preview as lives in the More menu). */
    #asChip() {
      const chip = this.element.querySelector("[data-te-as]");
      if (!chip) return;
      const who = this.previewAs ? env.game.actors.get(this.previewAs) : null;
      chip.hidden = !who;
      chip.innerHTML = who ? previewChipHtml(who, { L, F }) : "";
    }

    #paint(reindex = false) {
      this.canvas.set({ tree: this.draft, states: this.#states(), look: this.draft.look });
      if (reindex) this.canvas.reindex();
      this.canvas.select(this.sel.nodes);
      const status = this.element.querySelector("[data-te-status]");
      if (status) {
        const p = treeProblems(this.draft);
        status.textContent = [this.dirty ? L("BUXA.TreeEd.Unsaved") : L("BUXA.TreeEd.Saved"), ...p.map((x) => L(`BUXA.TreeEd.Problem.${x}`))].join(" · ");
        status.classList.toggle("is-dirty", this.dirty);
      }
      const discard = this.element.querySelector('[data-te="discard"]');
      if (discard) discard.disabled = !this.dirty;
      for (const [k, list] of [["undo", this.past], ["redo", this.future]]) { const b = this.element.querySelector(`[data-te="${k}"]`); if (b) b.disabled = !list.length; }
    }

    #decorate(ctx, g) {
      // Groups: a handle on the name (move) and the corner (resize) of the selected group.
      for (const gr of this.draft.groups) {
        if (gr.id !== this.sel.group) continue;
        const [x, y] = g.toScreen(gr.x, gr.y);
        const [x2, y2] = g.toScreen(gr.x + gr.w, gr.y + gr.h);
        ctx.strokeStyle = "#ffffff";
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(x - 4, y - 4, x2 - x + 8, y2 - y + 8);
        ctx.setLineDash([]);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(x2 - 6, y2 - 6, 12, 12);
      }
      // The line a right-click menu is about.
      // …or the line picked by a click (owner 2026-11-29).
      const ml = this.menuLine && this.draft.links.includes(this.menuLine) ? this.menuLine : this.sel.link !== null ? this.draft.links[this.sel.link] ?? null : null;
      if (ml && this.draft.nodes[ml.a] && this.draft.nodes[ml.b]) {
        const [na, nb] = [this.draft.nodes[ml.a], this.draft.nodes[ml.b]];
        const [ax, ay] = g.toScreen(na.x, na.y);
        const [bx, by] = g.toScreen(nb.x, nb.y);
        // From edge to edge, so it does not cover the two nodes.
        const len = Math.hypot(bx - ax, by - ay) || 1;
        const [ux, uy] = [(bx - ax) / len, (by - ay) / len];
        const [ra, rb] = [g.size(na) / 2 + 4, g.size(nb) / 2 + 4];
        ctx.save();
        ctx.strokeStyle = "rgba(255,255,255,.55)";
        ctx.lineWidth = Math.max(4, 7 * g.scale);
        ctx.beginPath();
        ctx.moveTo(ax + ux * ra, ay + uy * ra);
        ctx.lineTo(bx - ux * rb, by - uy * rb);
        ctx.stroke();
        ctx.restore();
      }
      // The link dot on the one selected node.
      if (this.sel.nodes.length === 1) {
        const n = this.draft.nodes[this.sel.nodes[0]];
        if (n) {
          const [x, y] = this.#dotOf(n, g);
          ctx.fillStyle = "#d9b25a";
          ctx.strokeStyle = "#0a0c16";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(x, y, 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
      if (this.op?.kind === "link") {
        const a = this.draft.nodes[this.op.from];
        const [ax, ay] = g.toScreen(a.x, a.y);
        const [bx, by] = g.toScreen(this.op.at[0], this.op.at[1]);
        ctx.strokeStyle = "#d9b25a";
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (this.op?.kind === "box") {
        const [x0, y0] = g.toScreen(this.op.from[0], this.op.from[1]);
        const [x1, y1] = g.toScreen(this.op.at[0], this.op.at[1]);
        ctx.fillStyle = "rgba(217,178,90,.1)";
        ctx.strokeStyle = "#d9b25a";
        ctx.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
        ctx.strokeRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
      }
    }

    #dotOf(n, g) {
      const [x, y] = g?.toScreen ? g.toScreen(n.x, n.y) : this.canvas.screenOf(n.x, n.y);
      const half = (SIZE_PX[n.size] ?? 44) * this.canvas.view.scale / 2;
      return [x + half + 6, y - half - 6];
    }

    // --- changes and history --------------------------------------------------------------------------------------
    #commit(next, { reindex = true } = {}) {
      if (!next || next === this.draft) return;
      this.loreOf = null;
      this.past.push(this.draft);
      if (this.past.length > HISTORY) this.past.shift();
      this.future = [];
      this.draft = next;
      this.dirty = true;
      this.sel.nodes = this.sel.nodes.filter((id) => next.nodes[id]); if (this.sel.link !== null && !next.links[this.sel.link]) this.sel.link = null;
      if (this.sel.group && !next.groups.some((g) => g.id === this.sel.group)) this.sel.group = null;
      this.#paint(reindex);
      this.#inspector();
    }

    #undo(back = true) {
      const from = back ? this.past : this.future;
      const to = back ? this.future : this.past;
      if (!from.length || this.op) return; // not mid-drag: the drag's start snapshot would land after the undo
      to.push(this.draft);
      this.draft = from.pop();
      this.dirty = true;
      this.sel.nodes = this.sel.nodes.filter((id) => this.draft.nodes[id]); if (this.sel.link !== null && !this.draft.links[this.sel.link]) this.sel.link = null;
      if (this.sel.group && !this.draft.groups.some((g) => g.id === this.sel.group)) this.sel.group = null;
      this.#paint(true);
      this.#inspector();
    }

    #select(nodes, group = null, link = null) {
      // Only nodes that exist (an add refused by a full tree must not leave a phantom selection behind).
      nodes = nodes.filter((id) => this.draft.nodes[id]);
      this.sel = { nodes, group, link: this.draft.links[link] ? link : null };
      this.rankAt = 0;
      this.canvas.select(nodes);
      this.canvas.redraw();
      this.#inspector();
    }

    #center() { const v = this.canvas.view; return [E.snap(v.x, this.snapOn ? E.GRID : 0), E.snap(v.y, this.snapOn ? E.GRID : 0)]; }

    #addAt(x, y, o = {}) {
      const id = newId();
      const first = !Object.keys(this.draft.nodes).length;
      const grid = this.snapOn ? E.GRID : 0;
      this.#commit(E.addNode(this.draft, E.newNode(id, E.snap(x, grid), E.snap(y, grid), { ...o, start: first })));
      this.#select([id]);
    }

    // --- canvas input ---------------------------------------------------------------------------------------------
    #groupAt(at) {
      const tol = 12 / this.canvas.view.scale;
      for (const g of [...this.draft.groups].reverse()) {
        if (Math.abs(at[0] - (g.x + g.w)) < tol && Math.abs(at[1] - (g.y + g.h)) < tol) return { g, part: "corner" };
        if (at[0] >= g.x && at[0] <= g.x + g.w && Math.abs(at[1] - g.y) < 18 / this.canvas.view.scale) return { g, part: "title" };
      }
      return null;
    }

    #down(e, id, at) {
      // The gold dot of the selected node: start a link.
      if (this.sel.nodes.length === 1) {
        const n = this.draft.nodes[this.sel.nodes[0]];
        const r = this.canvas.el.getBoundingClientRect();
        const [dx, dy] = n ? this.#dotOf(n) : [-1e9, -1e9];
        if (n && Math.hypot(e.clientX - r.left - dx, e.clientY - r.top - dy) < 11) return this.#start(e, { kind: "link", from: n.id, at });
      }
      if (id) {
        const keep = this.sel.nodes.includes(id);
        const nodes = e.shiftKey ? (keep ? this.sel.nodes.filter((x) => x !== id) : [...this.sel.nodes, id]) : keep ? this.sel.nodes : [id];
        this.#select(nodes);
        if (nodes.includes(id)) this.#start(e, { kind: "move", from: at, base: this.draft, ids: [...nodes], moved: false });
        return true;
      }
      // Owner 2026-11-29: a click on a line picks it (its colour, style, ends in the side panel).
      const li = E.linkAt(this.draft, at[0], at[1], 8 / this.canvas.view.scale);
      if (li >= 0) { this.linkClick = true; this.#select([], null, li); return true; }
      const hit = this.#groupAt(at);
      if (hit) { this.#select([], hit.g.id); return this.#start(e, { kind: hit.part === "corner" ? "size" : "group", from: at, base: this.draft, g: { ...hit.g } }); }
      // Board 61: a drag on empty space selects (Shift adds to the selection).
      return this.#start(e, { kind: "box", from: at, at, add: e.shiftKey });
    }

    #start(e, op) {
      this.op = op;
      const el = this.canvas.el;
      el.setPointerCapture(e.pointerId);
      const move = (ev) => { if (ev.pointerId === e.pointerId) this.#move(ev); };
      // (Drops that waited for the drag to end go on once it has: library.drop → whenIdle.)
      const done = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", cancel); for (const r of this.idlers.splice(0)) r(); };
      const up = (ev) => { if (ev.pointerId !== e.pointerId) return; done(); this.#up(ev); };
      // The press was taken away (touch scroll, a dialog, the window lost focus): drop what it was doing.
      const cancel = (ev) => { if (ev.pointerId !== e.pointerId) return; done(); this.#cancel(); };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointercancel", cancel);
      return true;
    }

    #cancel() {
      const op = this.op;
      this.op = null;
      if (op?.base) { this.draft = op.base; this.#paint(false); } else this.canvas.redraw();
    }

    #move(e) {
      const op = this.op;
      if (!op) return;
      const at = this.canvas.worldAt(e.clientX, e.clientY);
      op.at = at;
      const grid = this.snapOn ? E.GRID : 0;
      if (op.kind === "move") {
        const dx = at[0] - op.from[0];
        const dy = at[1] - op.from[1];
        if (!op.moved && Math.hypot(dx, dy) * this.canvas.view.scale < 4) return;
        op.moved = true;
        this.draft = E.moveNodes(op.base, op.ids, dx, dy, grid, op.base);
        this.#paint(false);
        return;
      }
      if (op.kind === "group") this.draft = E.patchGroup(op.base, op.g.id, { x: E.snap(op.g.x + at[0] - op.from[0], grid), y: E.snap(op.g.y + at[1] - op.from[1], grid) });
      if (op.kind === "size") this.draft = E.patchGroup(op.base, op.g.id, { w: Math.max(80, E.snap(op.g.w + at[0] - op.from[0], grid)), h: Math.max(80, E.snap(op.g.h + at[1] - op.from[1], grid)) });
      this.#paint(false);
    }

    #up(e) {
      const op = this.op;
      this.op = null;
      if (!op) return;
      if (op.kind === "link") {
        const to = this.canvas.hitAt(e.clientX, e.clientY);
        if (to && to !== op.from) this.#commit(E.connect(this.draft, op.from, to, this.linkMode ?? "to"), { reindex: false });
        else this.canvas.redraw();
        return;
      }
      if (op.kind === "box") {
        const tiny = Math.hypot(op.at[0] - op.from[0], op.at[1] - op.from[1]) * this.canvas.view.scale < 4;
        const ids = tiny ? [] : E.nodesIn(this.draft, op.from[0], op.from[1], op.at[0], op.at[1]);
        this.#select(op.add ? [...new Set([...this.sel.nodes, ...ids])] : ids);
        return;
      }
      if ((op.kind === "move" && op.moved) || op.kind === "group" || op.kind === "size") {
        const moved = this.draft;
        this.draft = op.base;
        this.#commit(moved);
      }
    }

    /** Board 61: right-click opens the menu of what is under the mouse: a node, a line, or empty space. */
    #context(e, id, at) {
      const host = this.element.querySelector(".bxf-te__main");
      const back = this.element.querySelector("[data-te-stage]");
      if (id) {
        const ids = this.sel.nodes.includes(id) ? this.sel.nodes : [id];
        if (!this.sel.nodes.includes(id)) this.#select([id]);
        return openMenu(host, e.clientX, e.clientY, menus.node(this.#api(), id, ids), { back });
      }
      const i = E.linkAt(this.draft, at[0], at[1], 10 / this.canvas.view.scale);
      if (i >= 0) {
        // The line the menu is about stays lit while it is open.
        this.menuLine = this.draft.links[i];
        this.canvas.redraw();
        return openMenu(host, e.clientX, e.clientY, menus.line(this.#api(), i), { back, onClose: () => { this.menuLine = null; this.canvas?.redraw(); } });
      }
      const grid = this.snapOn ? E.GRID : 0;
      return openMenu(host, e.clientX, e.clientY, menus.empty(this.#api(), [E.snap(at[0], grid), E.snap(at[1], grid)]), { back });
    }

    /** Toolbar menus (board 61): Add and More, opened under their button; a second click on the button closes it. */
    #toolMenu(what, b) {
      if (b.getAttribute("aria-expanded") === "true") return closeMenu();
      const host = this.element.querySelector(".bxf-te__main");
      const r = b.getBoundingClientRect();
      const o = { back: this.element.querySelector("[data-te-stage]"), trigger: b, onClose: () => b.setAttribute("aria-expanded", "false") };
      const menu = what === "add" ? openMenu(host, r.left, r.bottom + 4, menus.add(this.#api(), this.#center()), o) : openMenu(host, r.right, r.bottom + 4, menus.more(this.#api()), { ...o, alignRight: true });
      b.setAttribute("aria-expanded", "true");
      return menu;
    }

    /** What the menus may do to this editor. */
    #api() {
      return {
        treeId: this.options.treeId, draft: () => this.draft, commit: (t, o) => this.#commit(t, o), select: (ids) => this.#select(ids),
        addAt: (x, y, o) => this.#addAt(x, y, o), tool: (name) => this.#tool(name), previewAs: () => this.previewAs ?? null, snapOn: () => this.snapOn,
        setPreview: (id) => { this.previewAs = id; this.#asChip(); this.#paint(false); },
        // Board 62: drops from the library (and Foundry's own sidebars).
        hitAt: (x, y) => this.canvas.hitAt(x, y), worldAt: (x, y) => this.canvas.worldAt(x, y), flash: (id) => this.canvas.celebrate(id),
        rankOf: (id) => (this.sel.nodes.length === 1 && this.sel.nodes[0] === id ? this.rankAt : 0),
        showRanks: (rank) => { this.tab = "ranks"; this.rankAt = rank; this.#inspector(); },
        isAlive: () => this.rendered, whenIdle: () => (this.op ? new Promise((r) => this.idlers.push(r)) : null)
      };
    }

    // --- toolbar, keys, side panel --------------------------------------------------------------------------------
    #wire() {
      const root = this.element;
      const stage = root.querySelector("[data-te-stage]");
      stage.addEventListener("dragover", (e) => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; });
      stage.addEventListener("drop", (e) => { e.preventDefault(); library.drop(e, this.#api()); });
      library.show(root, library.isOpen(), () => this.#api());
      root.addEventListener("click", (e) => {
        const b = e.target.closest("[data-te]");
        if (b) this.#tool(b.dataset.te, b);
      });
      // Editor keys work on the canvas and the toolbar (not while typing in the side panel or inside a menu).
      root.querySelector(".bxf-te__main").addEventListener("keydown", (e) => { if (!e.target.closest("input, select, textarea, .bxf-tm")) this.#key(e); });
      // No key pressed in this window reaches Foundry's map shortcuts (Space pauses the game, Delete deletes tokens,
      // Ctrl+Z undoes on the map...). Escape still closes the window, Tab still moves the focus.
      const guard = (e) => { if (e.key !== "Escape" && e.key !== "Tab") e.stopPropagation(); };
      root.addEventListener("keydown", guard);
      root.addEventListener("keyup", guard);
      root.querySelector("[data-te-tpls]")?.addEventListener("click", async (e) => {
        const b = e.target.closest("[data-te-tpl]");
        if (!b) return;
        const box = root.querySelector("[data-te-tpls]");
        if (b.dataset.teTpl === "delete") { await share.removeTemplate(b.dataset.id); box.innerHTML = share.panelHtml(); return; }
        const [cx, cy] = this.#center();
        const node = share.place(b.dataset.id, cx, cy);
        if (!node) return;
        this.#commit(E.addNode(this.draft, node));
        this.#select([node.id]);
      });
      const ins = root.querySelector("[data-te-ins]");
      const self = this;
      const ed = {
        get draft() { return self.draft; }, get sel() { return self.sel; },
        get rankAt() { return shownRank(self.draft, self.sel, self.rankAt); }, set rankAt(v) { self.rankAt = v; }, set tab(v) { self.tab = v; },
        node: () => this.#node(), commit: (t, o) => this.#commit(t, o), select: (ids) => this.#select(ids), inspector: () => this.#inspector()
      };
      ins.addEventListener("click", (e) => panel.click(ed, e));
      ins.addEventListener("change", (e) => panel.change(ed, e));
      // Lore: every edit is kept at once, one undo step per node, without redrawing the panel under the cursor.
      ins.addEventListener("input", (e) => {
        const id = this.#node();
        if (e.target.dataset.ins !== "lore" || !id || !this.draft.nodes[id]) return;
        const next = E.patchNode(this.draft, id, { lore: e.target.value.slice(0, 4000) });
        if (this.loreOf !== id) { this.past.push(this.draft); if (this.past.length > HISTORY) this.past.shift(); this.future = []; this.loreOf = id; }
        this.draft = next; this.dirty = true; this.#paint(false);
      });
      ins.addEventListener("dragover", (e) => { if (e.target.closest("[data-ins-drop]")) e.preventDefault(); });
      ins.addEventListener("drop", (e) => panel.drop(ed, e));
    }

    async #tool(what, b) {
      const [cx, cy] = this.#center();
      switch (what) {
        case "library": return library.show(this.element);
        case "add": case "more": return this.#toolMenu(what, b);
        case "unpreview": this.previewAs = null; this.#asChip(); return this.#paint(false);
        case "templates": {
          const box = this.element.querySelector("[data-te-tpls]");
          box.hidden = !box.hidden;
          box.style.top = `${this.element.querySelector(".bxf-te__tools").offsetHeight + 6}px`;
          if (!box.hidden) box.innerHTML = share.panelHtml();
          return null;
        }
        case "export": return share.download(this.draft);
        case "import": {
          const tree = await share.pickFile();
          if (!tree) return null;
          const sure = await env.foundry.applications.api.DialogV2.confirm({ window: { title: L("BUXA.TreeEd.ImportTitle") }, classes: ["bxf", "bxf-dialog"], content: importAskHtml(tree.name, F), rejectClose: false }).catch(() => false);
          if (!sure) return null;
          // Undoable until Save; the tree keeps its name and who has it.
          this.#commit({ ...tree, name: this.draft.name, assigned: this.draft.assigned });
          return this.canvas.fit();
        }
        case "link": {
          // Board 60: which line a drag draws (leads to · both ways · exclusive "or").
          this.linkMode = b.dataset.mode;
          for (const x of this.element.querySelectorAll('[data-te="link"]')) { const on = x === b; x.classList.toggle("is-on", on); x.setAttribute("aria-checked", String(on)); }
          return null;
        }
        case "node": return this.#addAt(cx, cy);
        case "big": return this.#addAt(cx, cy, { size: "lg" });
        case "group": { const id = newId(); this.#commit(E.addGroup(this.draft, { id, ...E.groupBox(this.draft, this.sel.nodes, cx, cy), color: this.draft.color, name: L("BUXA.TreeEd.NewGroup") })); return this.#select([], id); }
        case "ring": case "chain": {
          const n = await this.#ask(L(`BUXA.TreeEd.${what === "ring" ? "RingAsk" : "ChainAsk"}`), what === "ring" ? 8 : 5);
          if (!n) return null;
          const r = what === "ring" ? E.ring(this.draft, n, cx, cy, Math.max(110, n * 18), newId) : E.chain(this.draft, n, cx - ((n - 1) * 88) / 2, cy, 88, newId);
          this.#commit(r.tree);
          return this.#select(r.ids);
        }
        case "undo": return this.#undo(true);
        case "redo": return this.#undo(false);
        case "snap": this.snapOn = !this.snapOn; return null;
        case "fit": return this.canvas.fit();
        case "save": return this.#save();
        case "discard": {
          // Back to the saved tree in one click, and still undoable (Ctrl+Z brings the changes back) until Save.
          if (!this.dirty) return null;
          const saved = trees.get(this.options.treeId)?.tree;
          if (!saved) return null;
          this.past.push(this.draft);
          if (this.past.length > HISTORY) this.past.shift();
          this.future = [];
          this.draft = structuredClone(saved);
          this.dirty = false;
          this.#select([]);
          return this.#paint(true);
        }
        default: return null;
      }
    }

    async #ask(title, value) {
      const n = await env.foundry.applications.api.DialogV2.prompt({
        window: { title }, classes: ["bxf", "bxf-dialog"],
        content: `<label class="bxf-field"><span>${L("BUXA.TreeEd.HowMany")}</span><input type="number" name="n" min="2" max="64" value="${value}" autofocus></label>`,
        ok: { label: L("BUXA.TreeEd.Make"), callback: (_e, b) => Number(b.form.elements.n.value) }
      }).catch(() => null);
      return Number.isInteger(n) && n >= 2 ? Math.min(64, n) : null;
    }

    #key(e) {
      // Keys used here never reach Foundry (they would act on the map: delete tokens, move them, copy them).
      if (["Delete", "Backspace", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key) || ((e.ctrlKey || e.metaKey) && /^[zyacvd]$/i.test(e.key))) e.stopPropagation();
      const ctrl = e.ctrlKey || e.metaKey;
      const ids = this.sel.nodes;
      // Escape first clears the selection; with nothing selected it closes the window as usual.
      if (e.key === "Escape" && (ids.length || this.sel.group || this.sel.link !== null)) { e.stopPropagation(); return this.#select([]); }
      if ((e.key === "Delete" || e.key === "Backspace") && this.sel.link !== null && !ids.length) { e.preventDefault(); const li = this.sel.link; this.#select([]); return this.#commit(E.disconnect(this.draft, li)); }
      if (ctrl && e.key.toLowerCase() === "z") { e.preventDefault(); return this.#undo(!e.shiftKey); }
      if (ctrl && e.key.toLowerCase() === "y") { e.preventDefault(); return this.#undo(false); }
      if (ctrl && e.key.toLowerCase() === "a") { e.preventDefault(); return this.#select(Object.keys(this.draft.nodes)); }
      if (ctrl && e.key.toLowerCase() === "c" && ids.length) return share.copy(this.draft, ids, this.options.treeId);
      if (ctrl && (e.key.toLowerCase() === "v" || e.key.toLowerCase() === "d")) {
        e.preventDefault();
        const source = e.key.toLowerCase() === "d" ? ids : null;
        if (source?.length) { const d = E.duplicate(this.draft, source, newId); this.#commit(d.tree); return this.#select(d.ids); }
        const d = share.paste(this.draft, this.options.treeId, this.#center());
        if (d?.ids.length) { this.#commit(d.tree); return this.#select(d.ids); }
        return null;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && (ids.length || this.sel.group)) {
        e.preventDefault();
        if (this.sel.group) return this.#commit(E.deleteGroup(this.draft, this.sel.group));
        return this.#commit(E.deleteNodes(this.draft, ids));
      }
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (step && ids.length) { e.preventDefault(); const k = e.shiftKey ? 5 : 1; return this.#commit(E.moveNodes(this.draft, ids, step[0] * E.GRID * k, step[1] * E.GRID * k, this.snapOn ? E.GRID : 0)); }
      return null;
    }

    async #inspector() {
      const box = this.element?.querySelector("[data-te-ins]");
      if (!box || !this.draft) return;
      // Renders can overlap (each change asks for one): only the newest is drawn.
      const turn = (this.insTurn = (this.insTurn ?? 0) + 1);
      const view = inspectorView(this.draft, this.sel, this.tab, this.rankAt, {
        localize: L, format: F, info, quests: (env.game.journal?.contents ?? []).filter((j) => j.flags?.[MODULE_ID]?.journal?.type === "quest").map((j) => ({ uuid: j.uuid, name: j.name })), currencies: activeCurrencies(readEconomy(env.game.settings.get(MODULE_ID, "economy"))).map((c) => ({ id: c.id, name: c.name })),
        trees: trees.list().filter((t) => t.id !== this.options.treeId).map((t) => ({ id: t.id, name: t.tree.name })),
        targets: targets(), abilities: abilities(), classes: classes(),
        nodesOf: (tid) => Object.values(trees.get(tid)?.tree.nodes ?? {}).map((x) => ({ id: x.id, label: x.label || x.id }))
      });
      const html = await env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/trees/inspector.hbs`, view);
      if (turn !== this.insTurn) return;
      // Tab from one field to the next commits the first and redraws the panel: keep the focus on the field it went to.
      const f = this.element.ownerDocument.activeElement;
      const at = f && box.contains(f) && f.dataset.ins ? `[data-ins="${f.dataset.ins}"]${f.dataset.i !== undefined ? `[data-i="${f.dataset.i}"]` : ""}` : null;
      box.innerHTML = html;
      enhanceTextBoxes(box); addPickButtons(box);
      if (at) box.querySelector(at)?.focus({ preventScroll: true });
    }

    #node() { return this.sel.nodes.length === 1 ? this.sel.nodes[0] : null; }

    async #save() {
      const clean = readTree(this.draft);
      if (!clean) return notices.warn(L("BUXA.TreeEd.SaveFailed"));
      // Nodes someone learned are going away: refund them, or keep their points spent.
      const lost = trees.orphans(this.options.treeId, clean);
      let refundLost = false;
      if (lost.length) {
        const choice = await env.foundry.applications.api.DialogV2.wait({
          window: { title: L("BUXA.TreeEd.LostTitle") }, classes: ["bxf", "bxf-dialog"], rejectClose: false,
          content: lostAskHtml(lost, F),
          buttons: [{ action: "refund", label: L("BUXA.TreeEd.LostRefund"), default: true }, { action: "keep", label: L("BUXA.TreeEd.LostKeep") }, { action: "cancel", label: L("BUXA.Common.Cancel") }]
        }).catch(() => "cancel");
        if (!choice || choice === "cancel") return null;
        refundLost = choice === "refund";
      }
      const r = await trees.edit(this.options.treeId, (cur) => E.savedOver(clean, cur), "tree-editor");
      if (r?.ok === false) return notices.warn(L("BUXA.TreeEd.SaveFailed"));
      if (refundLost) await trees.refundRemoved(this.options.treeId);
      this.dirty = false;
      this.#paint(false);
      notices.info(F("BUXA.TreeEd.SavedNote", { name: clean.name }));
      return null;
    }

    async close(options) {
      if (this.dirty && !options?.force) {
        const yes = await env.foundry.applications.api.DialogV2.confirm({ window: { title: L("BUXA.TreeEd.CloseTitle") }, classes: ["bxf", "bxf-dialog"], content: `<p>${L("BUXA.TreeEd.CloseAsk")}</p>` }).catch(() => false);
        if (!yes) return this;
      }
      closeMenu();
      this.canvas?.destroy();
      return super.close(options);
    }
  }
  return TreeEditor;
}
