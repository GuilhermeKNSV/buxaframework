import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { onEscape } from "../base/escape-stack.mjs";
import { indexFolders, dropFolder, canMoveFolder, nextTabName, planDeleteTab, roleFlag, MAIN_TAB, SORTS, folderChoices, descendants } from "../../core/directory/model.mjs";
import { buildDirectoryView, cardOf } from "./directory-context.mjs";
import { createFolderPanels } from "./folder-panels.mjs";
import { openItemMenu } from "../base/item-menu.mjs";
import { trimMenu } from "../../core/directory/menu-trim.mjs";
import { folderMenu, entryMenu, askDeleteFolder } from "./directory-menus.mjs";
import { pressedIn } from "../base/key-guard.mjs";
import { codexTabs, openCodexTab } from "../sidebar/codex.mjs";
import { menuPrefs } from "./menu-hooks.mjs";
import { readFolderKind, folderKindFlag } from "../../core/directory/folder-kind.mjs";

const T = `${TEMPLATE_ROOT}/directory`;

/**
 * A Buxa directory replacing one of Foundry's sidebar directories (M11a; spec directories-tools R1–R12, R32–R37,
 * R45; designs m5/ItemsDirectory A and m5/ActorsScenes). It extends Foundry's own directory class, so Foundry's
 * permission checks, create dialogs, context menus and drag data stay in charge (R2, R3); Buxa draws the list and
 * adds segments, tabs, the Main folder and the folder panels. No document is ever copied (I10).
 * cfg: { env, gateway, type: "Item" | "Actor" | "Scene", key, Base(applications), docOf(doc, { L, F }) → directory doc,
 *        segments: [{ id, test(doc) }], sorts: [ids], create(segment, folderId, directory) → Promise | null }
 */
export function createDirectoryClass(applications, cfg) {
  const { env, gateway, type } = cfg;
  const Base = cfg.Base(applications);
  const STORE = `bxf.dir.${cfg.key}`;
  const SORT_LIST = cfg.sorts ?? SORTS;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const read = () => { try { return JSON.parse(env.localStorage?.getItem(STORE) ?? "{}") ?? {}; } catch { return {}; } };
  const write = (s) => { try { env.localStorage?.setItem(STORE, JSON.stringify(s)); } catch { /* private window: per-session only */ } };
  const docOf = (d) => ({ created: d._stats?.createdTime ?? 0, ...cfg.docOf(d, { L, F }) });
  const SORT_ICONS = { manual: "fa-arrow-down-short-wide", name: "fa-arrow-down-a-z", rarity: "fa-gem", newest: "fa-clock-rotate-left", level: "fa-arrow-down-9-1" };
  const segmentOf = (id) => cfg.segments.find((x) => x.id === id) ?? cfg.segments[0] ?? null;
  const folderOf = (f) => ({ id: f.id, uuid: f.uuid, name: f.name, parent: f._source.folder ?? null, type: f.type, sort: f.sort ?? 0, color: f.color?.css ?? "", flag: f._source.flags?.[MODULE_ID]?.directory, kindFlag: f._source.flags?.[MODULE_ID]?.folder });
  const prefs = menuPrefs(env);

  class BuxaDirectory extends Base {
    static bxfCodex = Boolean(cfg.makes);
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-dir"],
      actions: {
        bxfSegment: BuxaDirectory.#segment, bxfSort: BuxaDirectory.#sort, bxfTab: BuxaDirectory.#tab,
        bxfAddTab: BuxaDirectory.#addTab, bxfOpenFolder: BuxaDirectory.#openFolder,
        bxfSelClear: BuxaDirectory.#selClear, bxfSelDelete: BuxaDirectory.#selDelete, bxfSelEdit: BuxaDirectory.#selEdit,
        bxfSelMove: BuxaDirectory.#selMove, bxfSelCopy: BuxaDirectory.#selCopy, bxfSegAct: BuxaDirectory.#segAct
      }
    };
    static PARTS = {
      header: { template: `${T}/header.hbs` },
      directory: { template: `${T}/list.hbs`, scrollable: [""] },
      footer: { template: `${T}/footer.hbs` }
    };
    static _entryPartial = `${T}/card.hbs`;
    static _folderPartial = `${T}/folder.hbs`;

    s = { tab: MAIN_TAB, segment: cfg.segments[0]?.id ?? "all", sort: "manual", query: "", ...read(), openFolders: [] };
    #panels = null;
    /** Ctrl / Cmd-click selection (R12, owner 2026-11-12): document ids. */
    sel = new Set();
    #remember() { const { tab, segment, sort, flat, closedGroups } = this.s; write({ tab, segment, sort, flat, closedGroups }); }

    /** Every folder of this type the user may see, and the documents of the current segment. */
    #data(everything = false) {
      const folders = (env.game.folders?.contents ?? []).filter((f) => f.type === type && (env.game.user.isGM || f.displayed)).map(folderOf);
      const all = this.collection.contents.filter((d) => d.visible).map(docOf);
      const seg = segmentOf(this.s.segment);
      const docs = seg && !everything ? all.filter((d) => seg.test(d)) : all;
      return { folders, docs, all };
    }
    #ix() { return indexFolders(this.#data().folders, type); }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const { folders, docs: shown, all } = this.#data();
      // A search looks through items, skills and effects alike.
      const docs = (this.s.query ?? "").trim() && !segmentOf(this.s.segment)?.view ? all : shown;
      const own = segmentOf(this.s.segment)?.view;
      try {
        // A segment with its own list (board 109 A: Categories) draws it; the rest is the folder view.
        if (own) context.v = own({ docs, s: this.s, card: (d) => cardOf(d, L, F) });
        else context.v = buildDirectoryView(folders, docs, { ...this.s, segment: segmentOf(this.s.segment)?.id ?? "all" }, { type, localize: L, format: F, isGM: env.game.user.isGM, allDocs: all });
      } catch (error) {
        // Safe mode (R30): the list says so instead of breaking the sidebar; the GM can switch Buxa's directory off.
        console.error(`${MODULE_ID} | ${cfg.key} directory`, error);
        context.v = { tabs: [], folders: [], entries: [], empty: true, emptyText: L("BUXA.Dir.Broken"), total: "" };
      }
      return context;
    }

    async _prepareHeaderContext(context, options) {
      await super._prepareHeaderContext(context, options);
      const seg = segmentOf(this.s.segment)?.id ?? cfg.key;
      Object.assign(context, {
        segments: cfg.makes ? codexTabs(L, seg) : [],
        placeholder: L(`BUXA.Dir.Search.${seg}`),
        sortLabel: L(`BUXA.Dir.Sort.${this.s.sort}`), sortIcon: SORT_ICONS[this.s.sort],
        createLabel: L(`BUXA.Dir.New.${seg}`),
        canCreateEntry: this._canCreateEntry(), canCreateFolder: this._canCreateFolder() && !cfg.makes, noSort: Boolean(segmentOf(this.s.segment)?.view)
      });
    }

    async _prepareFooterContext(context, options) {
      await super._prepareFooterContext(context, options);
      const n = this.sel.size;
      context.selection = n ? { text: F(n === 1 ? "BUXA.Dir.Sel.One" : "BUXA.Dir.Sel.Many", { n }), canDelete: this.#deletable().length > 0, canEdit: Boolean(cfg.edit) && env.game.user.isGM, canMove: env.game.user.isGM, canCopy: this.#copyable().length > 0 } : null;
      Object.assign(context, { tabs: context.v?.tabs ?? [], total: context.v?.total ?? "", canAddTab: env.game.user.isGM && !segmentOf(this.s.segment)?.view });
    }

    // Search (R35): a flat list of matches with their folder path; the list part redraws, the input keeps its text.
    _onSearchFilter(_event, query) {
      if ((query ?? "") === this.s.query) return;
      this.s.query = query ?? "";
      this.render({ parts: ["directory", "footer"] });
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      // GM: right-click a tab to rename or delete it (R8); deleting keeps everything in it (R5).
      if (env.game.user.isGM) {
        const ContextMenu = env.foundry.applications.ux.ContextMenu.implementation;
        new ContextMenu(this.element, "[data-bxf-dir-tab]:not(.is-main):not(.is-add)", [
          { label: "BUXA.Dir.RenameTab", icon: '<i class="fa-solid fa-pen"></i>', onClick: (_e, el) => this.#renameTab(el.dataset.bxfDirTab) },
          { label: "BUXA.Dir.DeleteTab", icon: '<i class="fa-solid fa-trash"></i>', onClick: (_e, el) => this.#deleteTab(el.dataset.bxfDirTab) }
        ], { jQuery: false, fixed: true });
      }
      // A pop-out directory has no folder panels (they live beside the sidebar and would be left behind).
      if (!this.isPopout) this.#panels = createFolderPanels({ env, directory: this, data: () => this.#data(), state: () => this.s, remember: () => this.#remember(), move: (d, to) => this.#moveGroup(d, to), moveFolder: (id, to) => this.#moveFolder(id, to), create: (folderId, at) => this.#make(folderId, at, folderId), createFolder: (folderId) => this.#createFolder(folderId), select: (id, card) => this.#select(id, card), selected: () => this.sel });
    }

    async _onRender(context, options) {
      // Before Foundry binds its search, which reads the box and would empty the query.
      const find = this.element.querySelector(".bxf-dir__head input[type=search]");
      if (find && find !== env.document.activeElement) find.value = this.s.query ?? "";
      await super._onRender(context, options);
      // Owner 2026-12-02: other modules add their footer button on every render (dd-import's Universal Battlemap
      // Import appends one in "renderSceneDirectory"). Foundry redraws the whole footer each time; Buxa often redraws
      // only the list, so the old ones stayed and piled up. Their buttons go here; the render hook (after this) adds
      // each one back once.
      for (const el of [...(this.element?.querySelector(".directory-footer")?.children ?? [])]) if (![...el.classList].some((c) => c.startsWith("bxf-dir__"))) el.remove();
      // Only the sidebar's own directory wires document-wide keys and clicks; a pop-out would leave them behind (leak).
      if (!this.#selWired && !this.isPopout) {
        this.#selWired = true;
        this.element.dataset.bxfDirOf = type;
        this.element.addEventListener("click", (e) => {
          const card = (e.ctrlKey || e.metaKey || e.shiftKey) && e.target.closest?.("[data-entry-id]");
          if (!card) return;
          e.preventDefault();
          e.stopImmediatePropagation();
          this.#select(card.dataset.entryId, e.shiftKey ? card : null);
        }, true);
        // Owner 2026-11-25: double-click anywhere on a card (picture, subtitle) opens its sheet, not only on the name.
        this.element.addEventListener("dblclick", (e) => {
          const card = e.target.closest?.(".directory-list [data-entry-id]");
          if (card && (type === "Scene" || !e.target.closest("[data-action=activateEntry]"))) this.openEntry(card.dataset.entryId);
        });
        // A plain click anywhere outside this list, its panels and Buxa's confirm dialog clears the selection (owner 2026-11-12).
        env.document.addEventListener("pointerdown", (e) => {
          if (!this.sel.size || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
          if (this.element?.contains(e.target) || e.target.closest?.(".bxf-dir-panels, .bxf-dir-view, .bxf-dialog, #context-menu, .bxf-imenu")) return;
          this.#clearSelection();
        }, true);
        // Escape clears a selection before anything else closes (ui/base/escape-stack); Delete deletes it.
        onEscape(() => { if (!this.sel.size) return false; this.#clearSelection(); return true; });
        env.addEventListener("keydown", (e) => {
          if ((e.ctrlKey || e.metaKey) && e.key?.toLowerCase() === "a" && this.#selectAll()) { e.preventDefault(); e.stopImmediatePropagation(); return; }
          // Only while this directory is the open tab: a hidden selection must not swallow Delete meant for the map.
          if (e.key !== "Delete" || !this.sel.size || !this.#owns(pressedIn()) || e.target.closest?.("input, textarea, select, [contenteditable]")) return;
          e.preventDefault(); e.stopImmediatePropagation(); this.#deleteSelected();
        }, true);
      }
      if (!this.#segWired) {
        // A segment with its own rows (Categories) takes right-clicks and drops on them; wired once, read per event.
        this.#segWired = true;
        const rowOf = (e) => { const seg = segmentOf(this.s.segment); const row = seg?.view && e.target.closest?.("[data-bxf-cat]"); return row ? { seg, row } : null; };
        this.element.addEventListener("contextmenu", (e) => { const hit = rowOf(e); if (!hit?.seg.menu) return; e.preventDefault(); e.stopImmediatePropagation(); hit.seg.menu(this, hit.row); }, true);
        this.element.addEventListener("dragover", (e) => { const hit = rowOf(e); if (!hit?.seg.drop) return; e.preventDefault(); hit.row.classList.add("is-drop"); }, true);
        this.element.addEventListener("dragleave", (e) => rowOf(e)?.row.classList.remove("is-drop"), true);
        this.element.addEventListener("drop", (e) => { const hit = rowOf(e); if (!hit?.seg.drop) return; e.preventDefault(); e.stopImmediatePropagation(); hit.row.classList.remove("is-drop"); hit.seg.drop(this, hit.row, e); }, true);
      }
      // Documents deleted elsewhere leave the selection (R12).
      for (const id of [...this.sel]) if (!this.collection.get(id)) this.sel.delete(id);
      this.#markSelection();
      // Tabs take drops (R8): an item or a folder dropped on a tab moves there.
      // Each element is wired once: renders that keep the footer would otherwise stack listeners (one drop, many imports).
      for (const el of this.element.querySelectorAll("[data-bxf-dir-tab]")) {
        if (el.dataset.bxfWired) continue;
        el.dataset.bxfWired = "1";
        el.addEventListener("dragover", (e) => { e.preventDefault(); el.classList.add("is-drop"); });
        el.addEventListener("dragleave", () => el.classList.remove("is-drop"));
        el.addEventListener("drop", (e) => { el.classList.remove("is-drop"); this.#dropOnTab(e, el.dataset.bxfDirTab); });
      }
      for (const el of this.element.querySelectorAll(".bxf-dir__fhead")) {
        if (el.dataset.bxfWired) continue;
        el.dataset.bxfWired = "1";
        el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this.#toggle(el.closest("[data-folder-id]").dataset.folderId, 0); } });
      }
      // Only the footer redrawn (picking, tabs bar): the panels keep their lists as they are.
      if (!options?.parts || options.parts.includes("directory")) { this.#panels?.refresh(); if (!this.isPopout) cfg.folderWindow?.View?.refresh(type); } else this.#panels?.mark();
    }

    /** Double-click: a scene is viewed (GM, owner 2026-12-05), everything else opens its sheet. */
    openEntry(id) {
      const doc = this.collection.get(id);
      if (!doc) return undefined;
      if (type === "Scene" && env.game.user.isGM) { env.clearTimeout(this.#clickWait); return doc.view(); }
      return doc.sheet?.render(true);
    }

    // A scene name opens its settings a moment after a single click, so a double-click can view it instead.
    #clickWait = null;
    #segWired = false;
    async _onClickEntry(event, target, options) {
      if (type !== "Scene") return super._onClickEntry(event, target, options);
      event.preventDefault();
      env.clearTimeout(this.#clickWait);
      if (event.detail > 1) return undefined;
      this.#clickWait = env.setTimeout(() => super._onClickEntry(event, target, options), 280);
      return undefined;
    }

    _onClose(options) { this.#panels?.closeAll(); super._onClose?.(options); }

    // Buxa's look for both right-click menus (owner 2026-11-12); Foundry still fires its hooks for other modules.
    _createContextMenus() {
      this._createContextMenu(this._getFolderContextOptions, ".folder .folder-header", { fixed: true, hookName: "getFolderContextOptions", parentClassHooks: false, classes: ["bxf", "bxf-ctx"] });
      this._createContextMenu(this._getEntryContextOptions, ".directory-item[data-entry-id]", { fixed: true, hookName: `get${this.documentName}ContextOptions`, parentClassHooks: false, classes: ["bxf", "bxf-ctx"] });
    }

    /** Folder menu (R34; shorter, owner 2026-12-26). Main and tabs never offer Delete (R6, I4). */
    _getFolderContextOptions() {
      return trimMenu(folderMenu(super._getFolderContextOptions(), {
        env, type, key: cfg.key, edit: cfg.folderWindow ? (id) => cfg.folderWindow.open({ type, folder: id }) : null,
        window: cfg.folderWindow?.View ? (id, at) => cfg.folderWindow.View.open(this.#host(), id, at) : null,
        create: (id, at) => this.#make(id, at), createFolder: (id) => this.#createFolder(id), setKind: (id, k) => this.#setKind(id, k),
        remove: (id) => { const f = env.game.folders.get(id); if (f) askDeleteFolder(env, f, descendants(this.#ix(), this.#data().all, id).entries.length); },
        canCreate: () => this._canCreateEntry(), canCreateFolder: () => this._canCreateFolder()
      }), prefs);
    }
    /** What a folder window needs from this list (ui/directory/folder-view). */
    #hostOnce = null;
    #host() {
      return this.#hostOnce ??= {
        directory: this, type, data: () => this.#data(true), state: () => this.s, move: (d, to) => this.#moveGroup(d, to), moveFolder: (id, to) => this.#moveFolder(id, to),
        create: (id, at) => this.#make(id, at, id), select: (id, card) => this.#select(id, card), selected: () => this.sel,
        placeholder: () => L(`BUXA.Dir.Search.${cfg.key}`)
      };
    }
    /** The picked entries, when this one is among them (dragging one of several drops them all). */
    groupOf(entry) { return this.#groupOf(entry); }

    /** Rarity or plain, keeping the folder's other rarity settings (types, order). */
    async #setKind(id, kind) {
      const f = env.game.folders.get(id);
      if (!f) return;
      const flag = folderKindFlag({ ...readFolderKind(f._source.flags?.[MODULE_ID]?.folder), kind });
      const res = await gateway.updateFlag(f, "folder", () => flag ?? undefined, { context: { action: "folder-kind" } });
      if (!res.ok) notices.warn(L("BUXA.Dir.Ctx.KindFailed"));
    }

    // New items and folders land where the user is looking (R7, R46): the open tab, or Main.
    _onCreateEntry(event, target) {
      event.stopPropagation();
      const folderId = target.closest("[data-folder-id]")?.dataset.folderId ?? dropFolder(this.#ix(), { tab: this.s.tab, create: true });
      return segmentOf(this.s.segment)?.view ? this.#create(folderId) : this.#make(folderId, target, this.s.tab !== MAIN_TAB ? this.s.tab : null);
    }
    /**
     * + asks what to make (owner 2026-12-26), then its own window opens. at: the button or the pointer's place;
     * parent: the folder a new folder goes in, undefined where a folder is not offered.
     */
    async #make(folderId, at, parent) {
      if (!cfg.makes || !at) return this.#create(folderId);
      const folder = parent !== undefined && this._canCreateFolder() ? ["-", { key: "folder", label: L("BUXA.Dir.Make.folder") }] : [];
      const key = await openItemMenu({ anchor: at, entries: [...cfg.makes().map((id) => ({ key: id, label: L(`BUXA.Dir.Make.${id}`) })), ...folder] });
      if (!key) return null;
      return key === "folder" ? this.#createFolder(parent) : cfg.create(key, folderId ?? null, this);
    }
    _onCreateFolder(event, target) {
      event.stopPropagation();
      const folderId = target.closest("[data-folder-id]")?.dataset.folderId ?? (this.s.tab !== MAIN_TAB ? this.s.tab : null);
      return this.#createFolder(folderId);
    }
    async #create(folderId) {
      const own = cfg.create?.(segmentOf(this.s.segment)?.id, folderId ?? null, this);
      if (own) return own;
      return this.documentClass.createDialog({ folder: folderId ?? null }, {}, { position: { width: 320 } });
    }
    #createFolder(folderId) {
      if (cfg.folderWindow) return cfg.folderWindow.open({ type, parent: folderId ?? null });
      return env.Folder.implementation.createDialog({ folder: folderId ?? null, type }, {}, {});
    }

    // Drops on blank space go to the open tab, or Main (R9); folders keep Foundry's own move with Buxa's guards.
    async _handleDroppedEntry(target, data) {
      const entry = await this._getDroppedEntryFromData(data);
      const intoFolder = target?.closest(".directory-item.folder")?.dataset.folderId;
      if (entry && intoFolder && this.#groupOf(entry).length > 1) return this.#moveGroup(entry, intoFolder);
      if (target) return super._handleDroppedEntry(target, data);
      if (!entry) return undefined;
      return this.#moveGroup(entry, dropFolder(this.#ix(), { tab: this.s.tab }));
    }

    /** Owner 2026-12-05: dragging one of several picked entries moves all of them. */
    #groupOf(entry) {
      if (!this.sel.has(entry.id) || this.sel.size < 2) return [entry];
      return [...this.sel].map((id) => this.collection.get(id)).filter(Boolean);
    }
    async #moveGroup(entry, folderId) {
      const docs = this.#groupOf(entry);
      for (const d of docs) await this.#moveEntry(d, folderId);
      if (docs.length > 1) this.#clearSelection();
      return entry;
    }
    async _handleDroppedFolder(target, data) {
      const folder = await env.foundry.utils.fromUuid(data.uuid);
      if (folder?.type === type && folder.pack == null) {
        const into = target?.closest(".directory-item.folder")?.dataset.folderId ?? (this.s.tab !== MAIN_TAB ? this.s.tab : null);
        return this.#moveFolder(folder.id, into);
      }
      return super._handleDroppedFolder(target, data);
    }

    async #moveEntry(entry, folderId) {
      if (!this._entryAlreadyExists(entry)) return this._createDroppedEntry(entry, { folder: folderId ?? null });
      if ((entry._source.folder ?? null) === (folderId ?? null)) return entry;
      const res = await gateway.update(entry, { folder: folderId ?? null }, { context: { action: "directory-move" } });
      if (!res.ok) notices.warn(F("BUXA.Dir.Why.move", { name: entry.name }));
      return entry;
    }
    async #moveFolder(folderId, into) {
      const check = canMoveFolder(this.#ix(), folderId, into ?? null, { maxDepth: this.collection.maxFolderDepth ?? 4 });
      if (!check.ok) return notices.warn(L(`BUXA.Dir.Why.${check.reason}`));
      const folder = env.game.folders.get(folderId);
      const res = await gateway.update(folder, { folder: into ?? null }, { context: { action: "directory-move-folder" } });
      if (!res.ok) notices.warn(F("BUXA.Dir.Why.move", { name: folder.name }));
      return folder;
    }
    async #dropOnTab(event, tab) {
      event.preventDefault();
      let data;
      try { data = JSON.parse(event.dataTransfer.getData("text/plain")); } catch { return; }
      // The Main tab means outside every folder; the Main folder takes drops on its own row.
      const to = tab === MAIN_TAB ? null : tab;
      if (data?.type === "Folder") {
        const folder = await env.foundry.utils.fromUuid(data.uuid);
        if (folder) await this.#moveFolder(folder.id, tab === MAIN_TAB ? null : tab);
        return;
      }
      if (data?.type !== type) return;
      const entry = await this._getDroppedEntryFromData(data);
      if (entry) await this.#moveGroup(entry, to);
    }

    async #renameTab(tabId) {
      const tab = env.game.folders.get(tabId);
      if (!tab) return;
      const { DialogV2 } = env.foundry.applications.api;
      const name = await DialogV2.prompt({
        window: { title: L("BUXA.Dir.RenameTab") }, classes: ["bxf", "bxf-dialog"],
        content: `<input type="text" name="name" maxlength="32" autofocus aria-label="${L("BUXA.A11y.Name")}">`,
        render: (_e, dialog) => { const i = dialog.element.querySelector("input[name=name]"); i.value = tab.name; i.select(); },
        ok: { label: L("BUXA.Dir.Rename"), icon: "", callback: (_e, b) => b.form.elements.name.value.trim() }
      }).catch(() => null);
      if (name && name !== tab.name) await gateway.update(tab, { name }, { context: { action: "directory-tab-rename" } });
    }
    async #deleteTab(tabId) {
      const tab = env.game.folders.get(tabId);
      const plan = planDeleteTab(this.#ix(), this.#data().all, tabId);
      if (!tab || !plan.ok) return;
      const { DialogV2 } = env.foundry.applications.api;
      const p = env.document.createElement("p");
      p.textContent = F("BUXA.Dir.DeleteTabAsk", { name: tab.name });
      const ok = await DialogV2.confirm({ window: { title: L("BUXA.Dir.DeleteTab") }, classes: ["bxf", "bxf-dialog"], content: p.outerHTML, yes: { label: L("BUXA.Dir.DeleteTab"), icon: "" }, no: { label: L("BUXA.Common.Cancel"), icon: "" } });
      if (!ok) return;
      // Contents first; the tab is deleted only when everything left it (nothing is lost if a move fails).
      for (const id of plan.moveFolders) {
        const res = await gateway.update(env.game.folders.get(id), { folder: null }, { context: { action: "directory-tab-delete" } });
        if (!res.ok) return notices.warn(F("BUXA.Dir.Why.move", { name: env.game.folders.get(id)?.name ?? id }));
      }
      for (const id of plan.moveDocs) {
        const res = await gateway.update(this.collection.get(id), { folder: null }, { context: { action: "directory-tab-delete" } });
        if (!res.ok) return notices.warn(F("BUXA.Dir.Why.move", { name: this.collection.get(id)?.name ?? id }));
      }
      if (this.collection.contents.some((i) => i._source.folder === tabId) || env.game.folders.contents.some((f) => f._source.folder === tabId)) return notices.warn(L("BUXA.Dir.Why.notEmpty"));
      await tab.delete();
      if (this.s.tab === tabId) { this.s.tab = MAIN_TAB; this.#remember(); }
      this.render();
    }

    /** Show one segment (the Effects list now lives here; board 20). */
    showSegment(segment) {
      this.s.segment = segmentOf(segment)?.id ?? this.s.segment;
      // Skills and effects share the Items list: asked for alone, they are searched for.
      this.s.query = ["skills", "effects"].includes(segment) ? L(`BUXA.Dir.Find.${segment}`) : "";
      this.s.cat = null;
      this.sel.clear();
      this.#panels?.closeAll();
      this.#remember();
      return this.render();
    }

    #selWired = false;
    /**
     * Ctrl+click picks or drops one; Shift+click (owner 2026-12-05) picks everything from the last one picked to
     * this one, in the order the list shows them (same list or panel only; otherwise just this one).
     */
    #anchor = null;
    #select(id, rangeCard = null) {
      const list = rangeCard?.closest("ol, [data-panel-list]");
      const cards = list ? [...list.querySelectorAll("[data-entry-id]")].map((el) => el.dataset.entryId) : [];
      const from = cards.indexOf(this.#anchor), to = cards.indexOf(id);
      if (rangeCard && from >= 0 && to >= 0) {
        for (const x of cards.slice(Math.min(from, to), Math.max(from, to) + 1)) this.sel.add(x);
      } else if (rangeCard) this.sel.add(id);
      else if (this.sel.has(id)) this.sel.delete(id); else this.sel.add(id);
      this.#anchor = id;
      this.#markSelection();
      this.render({ parts: ["footer"] });
    }
    #clearSelection() { this.#anchor = null; this.sel.clear(); this.#markSelection(); this.render({ parts: ["footer"] }); }
    /** Marks the selected cards in this list; its own panels mark theirs when they redraw. */
    #markSelection() {
      for (const el of this.element?.querySelectorAll("[data-entry-id]") ?? []) el.classList.toggle("is-selected", this.sel.has(el.dataset.entryId));
      this.#panels?.mark();
      cfg.folderWindow?.View?.mark(type);
    }
    /** A press in this list, its panels or its windows: only then are Delete and Ctrl+A its own. */
    #owns(el) { return el?.dataset?.bxfDirOf === type; }
    /** Selected documents this user may delete (Foundry's own permission check). */
    #deletable() {
      return [...this.sel].map((id) => this.collection.get(id)).filter((d) => d?.canUserModify?.(env.game.user, "delete"));
    }
    async #deleteSelected() {
      const docs = this.#deletable();
      if (!docs.length) return;
      const { DialogV2 } = env.foundry.applications.api;
      const p = env.document.createElement("p");
      p.textContent = F("BUXA.Dir.Sel.Ask", { n: docs.length, names: docs.slice(0, 5).map((d) => d.name).join(", ") + (docs.length > 5 ? "…" : "") });
      const ok = await DialogV2.confirm({ window: { title: L("BUXA.Dir.Sel.DeleteTitle") }, classes: ["bxf", "bxf-dialog"], content: p.outerHTML, yes: { label: F("BUXA.Dir.Sel.Delete", { n: docs.length }), icon: "" }, no: { label: L("BUXA.Common.Cancel"), icon: "" } });
      if (!ok) return;
      try {
        await this.documentClass.deleteDocuments(docs.map((d) => d.id));
      } catch (error) {
        console.error(`${MODULE_ID} | bulk delete`, error);
        notices.warn(L("BUXA.Dir.Sel.Failed"));
      }
      const left = docs.filter((d) => this.collection.get(d.id));
      if (left.length) notices.warn(F("BUXA.Dir.Sel.Left", { n: left.length }));
      this.sel.clear();
      this.render();
    }
    /**
     * Ctrl+A (owner 2026-12-05) picks every entry the list or folder panel under the mouse shows. Only with the mouse
     * over the directory or its panels and not typing: on the map Ctrl+A stays Foundry's (select every token).
     */
    #selectAll() {
      if (this.isPopout || env.document.activeElement?.closest?.("input, textarea, select, [contenteditable]")) return false;
      const over = [...env.document.querySelectorAll(":hover")].at(-1);
      const list = over?.closest?.("[data-panel-list]") ?? (this.element?.contains(over) ? this.element.querySelector(".directory-list") : null);
      if (!list) return false;
      for (const el of list.querySelectorAll("[data-entry-id]")) this.sel.add(el.dataset.entryId);
      this.#markSelection();
      this.render({ parts: ["footer"] });
      return true;
    }
    #picked() { return [...this.sel].map((id) => this.collection.get(id)).filter(Boolean); }
    /** Picked entries this user may copy (Foundry's own Duplicate rule: owner, and allowed to create). */
    #copyable() { return this.documentClass.canUserCreate?.(env.game.user) ? this.#picked().filter((d) => d.isOwner) : []; }
    /** Move to… (owner 2026-12-05): a short menu of every folder, the picked entries go there. */
    static async #selMove(_e, target) {
      const docs = this.#picked();
      if (!docs.length || !env.game.user.isGM) return;
      const key = await openItemMenu({ anchor: target, title: F("BUXA.Dir.Sel.MoveTitle", { n: docs.length }),
        entries: folderChoices(this.#ix()).map((f) => ({ key: f.id, label: f.name, detail: f.path })) });
      if (!key) return;
      for (const d of docs) await this.#moveEntry(d, key);
      this.#clearSelection();
    }
    /** Duplicate (owner 2026-12-05): the same copy Foundry's right-click Duplicate makes, for each; the copies stay picked. */
    /** A duplicate is a new item of its own: it gets a fresh stack key, so it never stacks with the original. */
    _prepareDuplicateData(doc) {
      const data = super._prepareDuplicateData(doc);
      if (type === "Item" && doc._source?.flags?.[MODULE_ID]?.item?.stack?.key) data.flags = { [MODULE_ID]: { item: { stack: { key: `stk${env.foundry.utils.randomID(12)}` } } } };
      return data;
    }

    static async #selCopy() {
      const docs = this.#copyable();
      const made = [];
      for (const d of docs) {
        try { made.push(await d.clone(this._prepareDuplicateData(d), { save: true, addSource: true, discardInvalidEmbedded: true })); } catch (error) { console.error(`${MODULE_ID} | duplicate`, error); }
      }
      const ok = made.filter(Boolean);
      if (ok.length < docs.length) notices.warn(F("BUXA.Dir.Sel.CopyFailed", { n: docs.length - ok.length }));
      this.sel = new Set(ok.map((d) => d.id));
      this.#anchor = null;
      this.render();
    }
    static #selClear() { this.#clearSelection(); }
    static #selDelete() { this.#deleteSelected(); }
    /** M11b (board 40): the selection opens the batch editor (GM). */
    static #selEdit() { cfg.edit?.([...this.sel].map((id) => this.collection.get(id)).filter(Boolean)); }

    /** Right-click on an entry (ui/directory/directory-menus): GM edit, what the list adds, duplicate, delete. */
    _getEntryContextOptions() {
      const docOf = (el) => this.collection.get(el?.dataset?.entryId);
      return trimMenu(entryMenu(super._getEntryContextOptions(), {
        env, extra: cfg.extraEntries?.(docOf, (d) => this.#groupOf(d)) ?? [], edit: cfg.edit ?? null, docOf, group: (d) => this.#groupOf(d),
        copy: () => BuxaDirectory.#selCopy.call(this), remove: () => this.#deleteSelected()
      }), prefs);
    }

    #toggle(folderId, depth) {
      this.#panels?.toggle(folderId, depth);
      this.render({ parts: ["directory"] });
    }

    static #segAct(e, el) { return segmentOf(this.s.segment)?.act?.(this, el, e); }
    static #segment(_e, el) { return cfg.makes ? openCodexTab(env, el.dataset.segment, this) : this.showSegment(el.dataset.segment); }
    static #sort(_e, target) { return this.pickSort(target); }
    /** One sort for the whole directory and every open folder panel (owner 2026-11-24): a short menu of the choices. */
    async pickSort(anchor) {
      const key = await openItemMenu({ anchor, title: L("BUXA.Dir.SortTitle"), subtitle: L("BUXA.Dir.SortEvery"),
        entries: SORT_LIST.map((k) => ({ key: k, label: L(`BUXA.Dir.SortBy.${k}`), icon: k === this.s.sort ? "use" : "" })) });
      if (!key || key === this.s.sort || !SORT_LIST.includes(key)) return;
      this.s.sort = key;
      this.#remember();
      this.render();
    }
    get sortView() { return { sortLabel: L(`BUXA.Dir.Sort.${this.s.sort}`), sortIcon: SORT_ICONS[this.s.sort] }; }
    static #tab(_e, el) { this.s.tab = el.dataset.tab; this.#panels?.closeAll(); this.#remember(); this.render({ parts: ["directory", "footer"] }); }
    static #openFolder(_e, el) { this.#toggle(el.closest("[data-folder-id]").dataset.folderId, 0); }
    static async #addTab() {
      if (!env.game.user.isGM) return;
      const ix = this.#ix();
      const tab = await env.Folder.implementation.create({ name: nextTabName(ix), type, sorting: "m", sort: (ix.tabs.at(-1)?.sort ?? 0) + 1, flags: { [MODULE_ID]: { directory: roleFlag("tab", type) } } });
      if (tab) { this.s.tab = tab.id; this.#remember(); this.render(); }
    }
  }

  return BuxaDirectory;
}

/** Active GM: make sure a directory has its Main folder (R6). Never adopts a folder by its name. */
export async function ensureMainFolder(env, type = "Item") {
  if (!env.game.user.isActiveGM) return null;
  const folders = env.game.folders.contents.filter((f) => f.type === type);
  const ix = indexFolders(folders.map((f) => ({ id: f.id, name: f.name, parent: f._source.folder ?? null, type: f.type, sort: f.sort ?? 0, flag: f._source.flags?.[MODULE_ID]?.directory })), type);
  if (ix.main) return ix.main;
  if (folders.some((f) => f.name === "Main")) notices.info(env.game.i18n.localize("BUXA.Dir.MainNameTaken"));
  return env.Folder.implementation.create({ name: "Main", type, color: "#c63d45", sorting: "m", sort: -1, flags: { [MODULE_ID]: { directory: roleFlag("main", type) } } });
}
