import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { createTreeCanvas } from "./tree-canvas.mjs";
import { inspectorView } from "./editor-inspector.mjs";
import * as E from "../../core/trees/edit.mjs";
import { readTree, treeProblems } from "../../core/trees/tree.mjs";
import { notices } from "../base/notices.mjs";
import { createEditorShare } from "./editor-share.mjs";
import { openMenu, closeMenu } from "./editor-menu.mjs";
import { createEditorMenus } from "./editor-context.mjs";

const HISTORY = 60;

/**
 * Tree editor (board 59, phase 3; owner 2026-11-14). The tree is edited as a draft on the same canvas players see
 * (with a grid); nothing is saved until Save. Undo / redo, copy / paste, box select, rings and chains for big trees.
 * Canvas: click a node to select (Shift adds), drag to move, drag its gold dot onto another node to link (again: both
 * ways, again: remove), Shift+drag on empty space to box-select, double-click empty space for a node, right-click a line
 * to remove it, drag a group's name to move it or its corner to resize it.
 * deps: { env, trees (services/trees), targets() → [{ value, label }] (stat rewards) }
 */
// New needs start with a sensible value (board 60 B).
const NEW_NEED = {
  level: () => ({ kind: "level", min: 5 }),
  attribute: (abilities) => ({ kind: "attribute", key: abilities[0]?.value ?? "str", min: 13 }),
  class: () => ({ kind: "class", names: [] }),
  node: () => ({ kind: "node", treeId: "", nodeId: "" }),
  spent: () => ({ kind: "spent", min: 5, groupId: "" })
};

export function createTreeEditorClass({ api }, BuxaAppMixin, { env, trees, targets = () => [], abilities = () => [], classes = () => [] }) {
  const { ApplicationV2, HandlebarsApplicationMixin } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const newId = () => env.foundry.utils.randomID(12);
  // Board 60 E: templates, one clipboard for every editor window, .json export / import.
  const share = createEditorShare({ env, newId });
  const menus = createEditorMenus({ env, trees, share, newId });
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
      return (env.foundry.applications.instances.get(id) ?? new TreeEditor({ id, treeId })).render({ force: true });
    }

    draft = null;
    sel = { nodes: [], group: null };
    tab = "node";
    rankAt = 0;
    snapOn = true;
    past = [];
    future = [];
    dirty = false;
    clip = null;
    canvas = null;
    op = null;

    get title() { return F("BUXA.TreeEd.Title", { name: this.draft?.name ?? trees.get(this.options.treeId)?.tree.name ?? "" }); }

    async _onFirstRender(context, options) {
      await super._onFirstRender?.(context, options);
      this.draft = structuredClone(trees.get(this.options.treeId)?.tree ?? null);
      if (!this.draft) { notices.warn(L("BUXA.Tree.Gone")); return this.close(); }
      const stage = this.element.querySelector("[data-te-stage]");
      this.canvas = createTreeCanvas(stage, {
        editing: true,
        onPointerDown: (e, id, at) => this.#down(e, id, at),
        onClick: (id) => { if (!id && !this.op) this.#select([], null); },
        onContext: (e, id, at) => this.#context(e, id, at),
        onDouble: (_e, id, at) => { if (!id) this.#addAt(at[0], at[1]); },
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
      chip.innerHTML = who ? `<span>${F("BUXA.TreeEd.PreviewingAs", { name: who.name })}</span><button type="button" data-te="unpreview" aria-label="${L("BUXA.TreeEd.StopPreview")}"><i class="fa-solid fa-xmark" inert></i></button>` : "";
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
      const half = (n.size === "lg" ? 64 : 44) * this.canvas.view.scale / 2;
      return [x + half + 6, y - half - 6];
    }

    // --- changes and history --------------------------------------------------------------------------------------
    #commit(next, { reindex = true } = {}) {
      if (!next || next === this.draft) return;
      this.past.push(this.draft);
      if (this.past.length > HISTORY) this.past.shift();
      this.future = [];
      this.draft = next;
      this.dirty = true;
      this.sel.nodes = this.sel.nodes.filter((id) => next.nodes[id]);
      if (this.sel.group && !next.groups.some((g) => g.id === this.sel.group)) this.sel.group = null;
      this.#paint(reindex);
      this.#inspector();
    }

    #undo(back = true) {
      const from = back ? this.past : this.future;
      const to = back ? this.future : this.past;
      if (!from.length) return;
      to.push(this.draft);
      this.draft = from.pop();
      this.dirty = true;
      this.sel.nodes = this.sel.nodes.filter((id) => this.draft.nodes[id]);
      this.#paint(true);
      this.#inspector();
    }

    #select(nodes, group = null) {
      this.sel = { nodes, group };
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
        const [dx, dy] = this.#dotOf(n);
        if (n && Math.hypot(e.clientX - r.left - dx, e.clientY - r.top - dy) < 11) return this.#start(e, { kind: "link", from: n.id, at });
      }
      if (id) {
        const keep = this.sel.nodes.includes(id);
        const nodes = e.shiftKey ? (keep ? this.sel.nodes.filter((x) => x !== id) : [...this.sel.nodes, id]) : keep ? this.sel.nodes : [id];
        this.#select(nodes);
        if (nodes.includes(id)) this.#start(e, { kind: "move", from: at, base: this.draft, ids: [...nodes], moved: false });
        return true;
      }
      const hit = this.#groupAt(at);
      if (hit) { this.#select([], hit.g.id); return this.#start(e, { kind: hit.part === "corner" ? "size" : "group", from: at, base: this.draft, g: { ...hit.g } }); }
      // Board 61: a drag on empty space selects (Shift adds to the selection).
      return this.#start(e, { kind: "box", from: at, at, add: e.shiftKey });
    }

    #start(e, op) {
      this.op = op;
      const el = this.canvas.el;
      el.setPointerCapture(e.pointerId);
      const move = (ev) => this.#move(ev);
      const up = (ev) => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); this.#up(ev); };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
      return true;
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
      if (id) {
        const ids = this.sel.nodes.includes(id) ? this.sel.nodes : [id];
        if (!this.sel.nodes.includes(id)) this.#select([id]);
        return openMenu(host, e.clientX, e.clientY, menus.node(this.#api(), id, ids));
      }
      const i = E.linkAt(this.draft, at[0], at[1], 10 / this.canvas.view.scale);
      if (i >= 0) return openMenu(host, e.clientX, e.clientY, menus.line(this.#api(), i));
      const grid = this.snapOn ? E.GRID : 0;
      return openMenu(host, e.clientX, e.clientY, menus.empty(this.#api(), [E.snap(at[0], grid), E.snap(at[1], grid)]));
    }

    /** Toolbar menus (board 61): Add and More, opened under their button. */
    #toolMenu(what, b) {
      const host = this.element.querySelector(".bxf-te__main");
      const r = b.getBoundingClientRect();
      return what === "add" ? openMenu(host, r.left, r.bottom + 4, menus.add(this.#api(), this.#center())) : openMenu(host, r.right - 240, r.bottom + 4, menus.more(this.#api()));
    }

    /** What the menus may do to this editor. */
    #api() {
      return {
        treeId: this.options.treeId, draft: () => this.draft, commit: (t, o) => this.#commit(t, o), select: (ids) => this.#select(ids),
        addAt: (x, y, o) => this.#addAt(x, y, o), tool: (name) => this.#tool(name), previewAs: () => this.previewAs ?? null, snapOn: () => this.snapOn,
        setPreview: (id) => { this.previewAs = id; this.#asChip(); this.#paint(false); }
      };
    }

    // --- toolbar, keys, side panel --------------------------------------------------------------------------------
    #wire() {
      const root = this.element;
      root.addEventListener("click", (e) => {
        const b = e.target.closest("[data-te]");
        if (b) this.#tool(b.dataset.te, b);
      });
      root.querySelector("[data-te-stage]").addEventListener("keydown", (e) => this.#key(e));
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
      ins.addEventListener("click", (e) => this.#insClick(e));
      ins.addEventListener("change", (e) => this.#insChange(e));
      ins.addEventListener("dragover", (e) => { if (e.target.closest("[data-ins-drop]")) e.preventDefault(); });
      ins.addEventListener("drop", (e) => this.#insDrop(e));
    }

    async #tool(what, b) {
      const [cx, cy] = this.#center();
      switch (what) {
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
          const sure = await env.foundry.applications.api.DialogV2.confirm({ window: { title: L("BUXA.TreeEd.ImportTitle") }, classes: ["bxf", "bxf-dialog"], content: `<p>${F("BUXA.TreeEd.ImportAsk", { name: tree.name })}</p>`, rejectClose: false }).catch(() => false);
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
        case "group": { const id = newId(); this.#commit(E.addGroup(this.draft, { id, x: cx - 160, y: cy - 160, w: 320, h: 320, color: this.draft.color, name: L("BUXA.TreeEd.NewGroup") })); return this.#select([], id); }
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
        case "discard": { this.draft = structuredClone(trees.get(this.options.treeId)?.tree ?? this.draft); this.past = []; this.future = []; this.dirty = false; this.#select([]); return this.#paint(true); }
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
      const view = inspectorView(this.draft, this.sel, this.tab, this.rankAt, {
        localize: L, format: F, info,
        trees: trees.list().filter((t) => t.id !== this.options.treeId).map((t) => ({ id: t.id, name: t.tree.name })),
        targets: targets(), abilities: abilities(), classes: classes(),
        nodesOf: (tid) => Object.values(trees.get(tid)?.tree.nodes ?? {}).map((x) => ({ id: x.id, label: x.label || x.id }))
      });
      box.innerHTML = await env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/trees/inspector.hbs`, view);
    }

    #node() { return this.sel.nodes.length === 1 ? this.sel.nodes[0] : null; }

    #insClick(e) {
      const tab = e.target.closest("[data-ins-tab]");
      if (tab) { this.tab = tab.dataset.insTab; return this.#inspector(); }
      const rank = e.target.closest("[data-ins-rank]");
      if (rank) { this.rankAt = Number(rank.dataset.insRank); return this.#inspector(); }
      const seg = e.target.closest("[data-ins-seg]");
      const id = this.#node();
      if (seg && id) return this.#commit(E.patchNode(this.draft, id, { [seg.dataset.insSeg]: seg.dataset.value }), { reindex: false });
      const b = e.target.closest("[data-ins-do]");
      if (!b) return null;
      const i = Number(b.dataset.i);
      const t = this.draft;
      const all = (patch) => this.sel.nodes.reduce((acc, x) => E.patchNode(acc, x, patch), t);
      switch (b.dataset.insDo) {
        case "start": return this.#commit(E.patchNode(t, id, { start: !t.nodes[id].start }), { reindex: false });
        case "noColor": return this.#commit(E.patchNode(t, id, { color: "" }), { reindex: false });
        case "img": { const FP = env.foundry.applications.apps.FilePicker.implementation; return new FP({ type: "image", current: t.nodes[id]?.img, callback: (path) => this.#commit(E.patchNode(this.draft, id, { img: path }), { reindex: false }) }).render(true); }
        case "rankMore": return this.#commit(E.setRanks(t, id, t.nodes[id].ranks.length + 1), { reindex: false });
        case "rankLess": this.rankAt = Math.min(this.rankAt, t.nodes[id].ranks.length - 2); return this.#commit(E.setRanks(t, id, t.nodes[id].ranks.length - 1), { reindex: false });
        case "reward": return this.#commit(E.addReward(t, id, this.rankAt, b.dataset.kind === "stat" ? { kind: "stat", target: { kind: "attribute", key: "con", field: "value" }, mode: "flat", value: 1 } : { kind: b.dataset.kind }), { reindex: false });
        case "unreward": return this.#commit(E.removeReward(t, id, this.rankAt, i), { reindex: false });
        case "statFlat": return this.#commit(E.patchReward(t, id, this.rankAt, i, { mode: "flat" }), { reindex: false });
        case "statPct": return this.#commit(E.patchReward(t, id, this.rankAt, i, { mode: "percent" }), { reindex: false });
        case "copyAll": notices.info(L("BUXA.TreeEd.Copied")); return this.#commit(E.copyRewardsToAll(t, id, this.rankAt), { reindex: false });
        case "need": return this.#commit(E.addNeed(t, id, NEW_NEED[b.dataset.kind]?.(abilities()) ?? { kind: b.dataset.kind }), { reindex: false });
        case "unneed": return this.#commit(E.removeNeed(t, id, i), { reindex: false });
        case "deleteGroup": return this.#commit(E.deleteGroup(t, this.sel.group));
        case "saveTemplate": return share.saveTemplate(t.nodes[id]);
        case "bg": case "groupBg": {
          // Background art (board 60): the tree's or the selected group's picture, faded behind the nodes.
          const g = this.sel.group;
          const FP = env.foundry.applications.apps.FilePicker.implementation;
          return new FP({ type: "image", current: b.dataset.insDo === "bg" ? t.bg : t.groups.find((x) => x.id === g)?.bg, callback: (path) => this.#commit(b.dataset.insDo === "bg" ? { ...this.draft, bg: path } : E.patchGroup(this.draft, g, { bg: path }), { reindex: false }) }).render(true);
        }
        case "noBg": return this.#commit({ ...t, bg: "" }, { reindex: false });
        case "noGroupBg": return this.#commit(E.patchGroup(t, this.sel.group, { bg: "" }), { reindex: false });
        case "flow": return this.#commit({ ...t, flow: t.flow === false }, { reindex: false });
        case "allSm": return this.#commit(all({ size: "sm" }), { reindex: false });
        case "allLg": return this.#commit(all({ size: "lg" }), { reindex: false });
        case "allSquare": return this.#commit(all({ shape: "square" }), { reindex: false });
        case "allRound": return this.#commit(all({ shape: "round" }), { reindex: false });
        case "duplicate": { const d = E.duplicate(t, this.sel.nodes, newId); this.#commit(d.tree); return this.#select(d.ids); }
        case "delete": return this.#commit(E.deleteNodes(t, this.sel.nodes));
        default: return null;
      }
    }

    #insChange(e) {
      const f = e.target.dataset.ins;
      if (!f) return;
      const id = this.#node();
      const t = this.draft;
      const v = e.target.value;
      const i = Number(e.target.dataset.i);
      const num = Number(v);
      const keep = { reindex: false };
      switch (f) {
        case "label": return this.#commit(E.patchNode(t, id, { label: v.slice(0, 80) }), keep);
        case "rarity": return this.#commit(E.patchNode(t, id, { rarity: v }), keep);
        case "color": return this.#commit(E.patchNode(t, id, { color: v }), keep);
        case "lore": return this.#commit(E.patchNode(t, id, { lore: v.slice(0, 4000) }), keep);
        case "cost": return this.#commit(E.patchRank(t, id, this.rankAt, { cost: Math.max(0, Math.min(99, Math.round(num) || 0)) }), keep);
        case "statValue": return this.#commit(E.patchReward(t, id, this.rankAt, i, { value: Number.isFinite(num) ? num : 0 }), keep);
        case "statTarget": { const [kind, key, field] = v.split(":"); return this.#commit(E.patchReward(t, id, this.rankAt, i, { target: { kind, key, field } }), keep); }
        case "needMin": return this.#commit(E.patchNeed(t, id, i, { min: Math.max(1, Math.round(num) || 1) }), keep);
        case "needTree": return this.#commit(E.patchNeed(t, id, i, { treeId: v }), keep);
        case "needKey": return this.#commit(E.patchNeed(t, id, i, { key: v }), keep);
        case "needScore": return this.#commit(E.patchNeed(t, id, i, { min: Math.max(0, Math.round(num) || 0) }), keep);
        case "needClass": return this.#commit(E.patchNeed(t, id, i, { names: v.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean).slice(0, 8) }), keep);
        case "needNodeTree": return this.#commit(E.patchNeed(t, id, i, { treeId: v, nodeId: "" }), keep);
        case "needNode": return this.#commit(E.patchNeed(t, id, i, { nodeId: v }), keep);
        case "needGroup": return this.#commit(E.patchNeed(t, id, i, { groupId: v }), keep);
        case "rankCur": return this.#commit(E.patchRank(t, id, this.rankAt, { cur: v }), keep);
        case "rewardTree": return this.#commit(E.patchReward(t, id, this.rankAt, i, { treeId: v }), keep);
        case "groupCap": return this.#commit(E.patchGroup(t, this.sel.group, { capstone: v }), keep);
        case "groupName": return this.#commit(E.patchGroup(t, this.sel.group, { name: v.slice(0, 80) }), keep);
        case "groupColor": return this.#commit(E.patchGroup(t, this.sel.group, { color: v }), keep);
        case "allColor": return this.#commit(this.sel.nodes.reduce((acc, x) => E.patchNode(acc, x, { color: v }), t), keep);
        default: return null;
      }
    }

    #insDrop(e) {
      const zone = e.target.closest("[data-ins-drop]");
      if (!zone) return;
      e.preventDefault();
      let data = null;
      try { data = JSON.parse(e.dataTransfer.getData("text/plain")); } catch { /* not ours */ }
      if (data?.type !== "Item" || !data.uuid) return notices.warn(L("BUXA.TreeEd.DropItem"));
      const id = this.#node();
      const [what, i, field] = zone.dataset.insDrop.split(":");
      if (what === "reward") this.#commit(E.patchReward(this.draft, id, this.rankAt, Number(i), { [field]: data.uuid }), { reindex: false });
      if (what === "need") this.#commit(E.patchNeed(this.draft, id, Number(i), { uuid: data.uuid }), { reindex: false });
    }

    async #save() {
      const clean = readTree(this.draft);
      if (!clean) return notices.warn(L("BUXA.TreeEd.SaveFailed"));
      // Nodes someone learned are going away: refund them, or keep their points spent.
      const lost = trees.orphans(this.options.treeId, clean);
      let refundLost = false;
      if (lost.length) {
        const choice = await env.foundry.applications.api.DialogV2.wait({
          window: { title: L("BUXA.TreeEd.LostTitle") }, classes: ["bxf", "bxf-dialog"], rejectClose: false,
          content: `<p>${F("BUXA.TreeEd.LostAsk", { who: lost.map((x) => `${x.name} (${x.nodes})`).join(", ") })}</p>`,
          buttons: [{ action: "refund", label: L("BUXA.TreeEd.LostRefund"), default: true }, { action: "keep", label: L("BUXA.TreeEd.LostKeep") }, { action: "cancel", label: L("BUXA.Common.Cancel") }]
        }).catch(() => "cancel");
        if (!choice || choice === "cancel") return null;
        refundLost = choice === "refund";
      }
      const r = await trees.edit(this.options.treeId, () => clean, "tree-editor");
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
