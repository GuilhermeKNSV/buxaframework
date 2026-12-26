import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { folderView, freeSpot } from "../../core/directory/folder-view.mjs";
import { cardOf } from "./directory-context.mjs";

const STORE = "bxf.dir.windows";
const MIN = 260;

/**
 * A folder as a window of its own (owner 2026-12-26): right-click a folder → Open as window. Pictures in a grid, its
 * folders on top. Any number can be open, moved and resized; things are dragged between them, onto a folder, onto a
 * creature, a sheet or the map. Selection, menus, sorting and moving are the sidebar list's own (host), so a window
 * never behaves differently from the list. Where each folder's window was is remembered in this browser.
 * host: { directory, type, data() → { folders, docs }, state(), move(doc, folderId), moveFolder(id, into),
 *         create(folderId), select(id, card), selected() → Set, placeholder() }
 */
export function createFolderViewClass({ api }, BuxaAppMixin, { env }) {
  const { ApplicationV2, HandlebarsApplicationMixin } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const read = () => { try { return JSON.parse(env.localStorage?.getItem(STORE) ?? "{}") ?? {}; } catch { return {}; } };
  const keep = (id, at) => {
    const all = Object.entries({ ...read(), [id]: at }).slice(-60);
    try { env.localStorage?.setItem(STORE, JSON.stringify(Object.fromEntries(all))); } catch { /* private window */ }
  };
  const open = new Map();

  class FolderView extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-dir-view"], tag: "div",
      window: { resizable: true, minimizable: true },
      position: { width: 340, height: 460 },
      actions: { bxfFvGo: FolderView.#go, bxfFvSort: FolderView.#sort, bxfFvNew: FolderView.#new }
    };
    static PARTS = {
      head: { template: `${TEMPLATE_ROOT}/directory/view-head.hbs` },
      body: { template: `${TEMPLATE_ROOT}/directory/view-body.hbs`, scrollable: [".bxf-fv__grid"] }
    };

    constructor({ host, folderId, ...options }) {
      super(options);
      this.host = host;
      this.folderId = folderId;
      this.at = folderId;
      this.query = "";
      this.dragging = false;
    }
    get folder() { return env.game.folders.get(this.folderId) ?? null; }
    get title() { return this.view?.main === this.view?.root && this.view?.main ? L("BUXA.Dir.Main") : this.folder?.name ?? ""; }

    async _prepareContext() {
      const { folders, docs } = this.host.data();
      const s = this.host.state();
      const v = this.view = folderView(folders, docs, this.folderId, { type: this.host.type, at: this.at, query: this.query, sort: s.sort });
      this.sorted = s.sort;
      if (!v) return { rows: [], entries: [], empty: false };
      this.at = v.at.id;
      const entries = v.entries.map((d) => { const c = cardOf(d, L, F); return { ...c, pic: c.wide ? c.thumb : c.img }; });
      return {
        rows: v.rows.map((r) => r.map((x) => ({ id: x.folder.id, all: x.all, on: x.on, name: x.all ? L("BUXA.Dir.All") : x.folder.name, color: x.all ? "var(--bxf-accent)" : x.folder.color || "var(--bxf-line-strong)" }))),
        entries, wide: this.host.type === "Scene", listId: `w-${this.folderId}`,
        empty: !entries.length, emptyText: L(this.query ? "BUXA.Dir.NoMatch" : "BUXA.Dir.FolderEmpty"),
        query: this.query, placeholder: this.host.placeholder(), canCreate: this.host.directory._canCreateEntry(), ...this.host.directory.sortView
      };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const el = this.element;
      el.dataset.bxfDirOf = this.host.type;
      el.style.setProperty("--f", this.folder?.color?.css || "var(--bxf-accent)");
      const on = (type, fn, o) => this.bxfScope.listen(el, type, fn, o);
      on("input", (e) => { if (e.target.name === "fvsearch") { this.query = e.target.value; this.render({ parts: ["body"] }); } });
      on("click", (e) => {
        const card = e.target.closest("[data-entry-id]");
        if (!card) return;
        if (e.ctrlKey || e.metaKey || e.shiftKey) { e.preventDefault(); this.host.select(card.dataset.entryId, e.shiftKey ? card : null); }
        // A scene is only viewed by a double click, as in the list.
        else if (this.host.type !== "Scene" && e.target.closest("[data-action=activateEntry]") && e.detail < 2) this.host.directory.openEntry(card.dataset.entryId);
      });
      on("dblclick", (e) => {
        const card = e.target.closest("[data-entry-id]");
        if (card && (this.host.type === "Scene" || !e.target.closest("[data-action=activateEntry]"))) this.host.directory.openEntry(card.dataset.entryId);
      });
      this.#wireDrag(on);
      const ContextMenu = env.foundry.applications.ux.ContextMenu.implementation;
      const look = { jQuery: false, fixed: true, classes: ["bxf", "bxf-ctx"] };
      new ContextMenu(el, "[data-entry-id]", this.host.directory._getEntryContextOptions(), look);
      new ContextMenu(el, ".folder .folder-header", this.host.directory._getFolderContextOptions(), look);
    }

    #wireDrag(on) {
      const el = this.element;
      const clear = () => { for (const x of el.querySelectorAll(".is-drop")) x.classList.remove("is-drop"); };
      on("dragstart", (e) => {
        const card = e.target.closest("[data-entry-id]");
        const fold = e.target.closest("[data-folder-id]");
        const data = card ? this.host.directory.collection.get(card.dataset.entryId)?.toDragData() : fold ? env.game.folders.get(fold.dataset.folderId)?.toDragData() : null;
        if (!data) return;
        this.dragging = true;
        e.dataTransfer.setData("text/plain", JSON.stringify(data));
      });
      on("dragend", () => { this.dragging = false; this.render(); });
      on("dragover", (e) => {
        if (e.defaultPrevented) return; // an item over a creature: that creature shows it
        e.preventDefault();
        clear();
        (e.target.closest(".bxf-fv__fold") ?? el.querySelector(".bxf-fv__grid"))?.classList.add("is-drop");
      });
      on("dragleave", (e) => { if (!el.contains(e.relatedTarget)) clear(); });
      on("drop", async (e) => {
        e.preventDefault();
        clear();
        this.dragging = false;
        let d;
        try { d = JSON.parse(e.dataTransfer.getData("text/plain")); } catch { return; }
        const into = e.target.closest(".bxf-fv__fold")?.dataset.folderId ?? this.at;
        const dir = this.host.directory;
        if (d?.type === "Folder") {
          const f = await env.foundry.utils.fromUuid(d.uuid);
          if (f && f.type === this.host.type && f.id !== into) await this.host.moveFolder(f.id, into);
        } else if (d?.type === dir.documentName) {
          const entry = await dir._getDroppedEntryFromData(d);
          // Let go over the picture it came from, or somewhere in the folder that already holds it: nothing to do.
          const shown = !e.target.closest(".bxf-fv__fold") && entry && this.view?.entries.some((x) => x.id === entry.id);
          if (entry && !shown) await this.host.move(entry, into);
        }
        this.render();
      });
    }

    async _onRender(context, options) {
      await super._onRender(context, options);
      if (this.window?.title) this.window.title.textContent = this.title;
      this.mark();
    }
    mark() { const sel = this.host.selected(); for (const c of this.element?.querySelectorAll("[data-entry-id]") ?? []) c.classList.toggle("is-selected", sel.has(c.dataset.entryId)); }

    _onPosition(position) {
      super._onPosition?.(position);
      if (this.rendered && !this.minimized) this.last = { left: position.left, top: position.top, width: position.width, height: position.height };
    }
    _onClose(options) {
      if (this.last) keep(this.folderId, this.last);
      open.delete(this.folderId);
      super._onClose?.(options);
    }

    static #go(_e, el) { this.at = el.closest("[data-folder-id]").dataset.folderId; this.render({ parts: ["body"] }); }
    static #sort(_e, el) { return this.host.directory.pickSort(el); }
    static #new(_e, el) { return this.host.create(this.at, el); }

    /** One window per folder: asking again brings it to the front. near: { x, y } where it was asked for. */
    static open(host, folderId, near = null) {
      const have = open.get(folderId);
      if (have) { if (have.minimized) have.maximize(); have.bringToFront(); return have; }
      const last = read()[folderId];
      const width = Math.max(MIN, last?.width ?? 340);
      const height = Math.max(MIN, Math.min(last?.height ?? 460, env.innerHeight - 40));
      // Beside the sidebar and the windows already open, so things can be dragged from one to the other at once.
      const side = env.document.getElementById("sidebar")?.getBoundingClientRect();
      const taken = [...open.values()].filter((w) => w.rendered && !w.minimized).map((w) => w.position);
      const spot = freeSpot({ width, height, taken, room: { width: side?.width ? side.left : env.innerWidth, height: env.innerHeight }, top: near ? near.y - 60 : 120 });
      const fit = (n, size, room) => Math.round(Math.max(8, Math.min(n, room - size - 8)));
      const left = fit(last?.left ?? spot.left, width, env.innerWidth);
      const top = fit(last?.top ?? spot.top, height, env.innerHeight);
      const app = new FolderView({ id: `bxf-folder-${folderId}`, host, folderId, position: { width, height, left, top } });
      open.set(folderId, app);
      app.render({ force: true });
      return app;
    }
    static of(type) { return [...open.values()].filter((w) => w.host.type === type && w.rendered); }
    /** The list was redrawn: its windows follow. A window whose folder is gone closes; nothing is redrawn mid-drag. */
    static refresh(type) { for (const w of FolderView.of(type)) { if (!w.folder) w.close(); else if (!w.dragging) w.render({ parts: w.sorted === w.host.state().sort ? ["body"] : ["head", "body"] }); } }
    static mark(type) { for (const w of FolderView.of(type)) w.mark(); }
  }
  return FolderView;
}
