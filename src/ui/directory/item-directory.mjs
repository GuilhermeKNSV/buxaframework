import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { effectOf } from "../../core/effects/template.mjs";
import { indexFolders, dropFolder, canMoveFolder, nextTabName, planDeleteTab, roleOf, roleFlag, MAIN_TAB, SORTS } from "../../core/directory/model.mjs";
import { shortLine } from "../apps/effects-context.mjs";
import { buildDirectoryView } from "./directory-context.mjs";
import { createFolderPanels } from "./folder-panels.mjs";

const T = `${TEMPLATE_ROOT}/directory`;
const STORE = "bxf.dir.items";

/**
 * The Buxa Items directory (M11a; spec directories-tools R1–R12, R32–R37, R45; design m5/ItemsDirectory, owner
 * pick A: folders open as panels beside the sidebar). It extends Foundry's own ItemDirectory, so Foundry's
 * permission checks, create dialogs, context menus and drag data stay in charge (R2, R3); Buxa draws the list
 * and adds the Items / Effects switch, tabs, the Main folder and the panels. No document is ever copied (I10).
 * deps: { env, gateway, effects: { create(name) }, openEffectEditor(item), resourceLabel }
 */
export function createItemDirectoryClass(applications, { env, gateway, effects = null, openEffectEditor = () => {} }) {
  const Base = applications.sidebar.tabs.ItemDirectory;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const read = () => { try { return JSON.parse(env.localStorage?.getItem(STORE) ?? "{}") ?? {}; } catch { return {}; } };
  const write = (s) => { try { env.localStorage?.setItem(STORE, JSON.stringify(s)); } catch { /* private window: per-session only */ } };

  /** A world item as the directory sees it. */
  function docOf(item) {
    const rules = readItemRules(item._source?.flags?.[MODULE_ID]?.item);
    const effect = effectOf(rules);
    return {
      id: item.id, uuid: item.uuid, name: item.name, img: item.img, folder: item._source.folder ?? null, sort: item.sort ?? 0,
      rarity: rules?.rarity ?? "common", kind: rules?.kind ?? "item",
      typeLabel: rules?.typeLabel || L(env.CONFIG.Item.typeLabels?.[item.type] ?? item.type),
      level: rules?.requirement?.level ?? null, quantity: item.system?.quantity ?? 1,
      effect: Boolean(effect), harmful: effect?.nature === "harmful",
      line: effect ? shortLine(effect, { L, F }) : undefined, label: rules?.typeLabel ?? ""
    };
  }
  const folderOf = (f) => ({ id: f.id, uuid: f.uuid, name: f.name, parent: f._source.folder ?? null, type: f.type, sort: f.sort ?? 0, color: f.color?.css ?? "", flag: f._source.flags?.[MODULE_ID]?.directory });

  class BuxaItemDirectory extends Base {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-dir"],
      actions: {
        bxfSegment: BuxaItemDirectory.#segment, bxfSort: BuxaItemDirectory.#sort, bxfTab: BuxaItemDirectory.#tab,
        bxfAddTab: BuxaItemDirectory.#addTab, bxfOpenFolder: BuxaItemDirectory.#openFolder
      }
    };
    static PARTS = {
      header: { template: `${T}/header.hbs` },
      directory: { template: `${T}/list.hbs`, scrollable: [""] },
      footer: { template: `${T}/footer.hbs` }
    };
    static _entryPartial = `${T}/card.hbs`;
    static _folderPartial = `${T}/folder.hbs`;

    s = { tab: MAIN_TAB, segment: "items", sort: "manual", query: "", ...read(), openFolders: [] };
    #panels = null;
    #remember() { const { tab, segment, sort } = this.s; write({ tab, segment, sort }); }

    /** Every folder of this type the user may see, and the documents of the current segment. */
    #data() {
      const folders = (env.game.folders?.contents ?? []).filter((f) => f.type === "Item" && (env.game.user.isGM || f.displayed)).map(folderOf);
      const all = this.collection.contents.filter((d) => d.visible).map(docOf);
      const docs = all.filter((d) => (this.s.segment === "effects") === d.effect);
      return { folders, docs, all };
    }
    #ix() { return indexFolders(this.#data().folders, "Item"); }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const { folders, docs, all } = this.#data();
      try {
        context.v = buildDirectoryView(folders, docs, this.s, { type: "Item", localize: L, format: F, isGM: env.game.user.isGM, allDocs: all });
      } catch (error) {
        // Safe mode (R30): the list says so instead of breaking the sidebar; the GM can switch Buxa's directory off.
        console.error(`${MODULE_ID} | items directory`, error);
        context.v = { tabs: [], folders: [], entries: [], empty: true, emptyText: L("BUXA.Dir.Broken"), total: "" };
      }
      return context;
    }

    async _prepareHeaderContext(context, options) {
      await super._prepareHeaderContext(context, options);
      const sortKey = `BUXA.Dir.Sort.${this.s.sort}`;
      Object.assign(context, {
        segments: ["items", "effects"].map((id) => ({ id, label: L(`BUXA.Dir.Seg.${id}`), on: this.s.segment === id })),
        placeholder: L(this.s.segment === "effects" ? "BUXA.Dir.SearchEffects" : "BUXA.Dir.SearchItems"),
        sortLabel: L(sortKey), sortIcon: { manual: "fa-arrow-down-short-wide", name: "fa-arrow-down-a-z", rarity: "fa-gem" }[this.s.sort],
        createLabel: L(this.s.segment === "effects" ? "BUXA.Dir.NewEffect" : "BUXA.Dir.NewItem"),
        canCreateEntry: this._canCreateEntry(), canCreateFolder: this._canCreateFolder()
      });
    }

    async _prepareFooterContext(context, options) {
      await super._prepareFooterContext(context, options);
      Object.assign(context, { tabs: context.v?.tabs ?? [], total: context.v?.total ?? "", canAddTab: env.game.user.isGM });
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
      this.#panels = createFolderPanels({ env, directory: this, data: () => this.#data(), state: () => this.s, move: (d, to) => this.#moveEntry(d, to), moveFolder: (id, to) => this.#moveFolder(id, to), create: (folderId) => this.#create(folderId), createFolder: (folderId) => this.#createFolder(folderId) });
    }

    async _onRender(context, options) {
      await super._onRender(context, options);
      // Tabs take drops (R8): an item or a folder dropped on a tab moves there.
      for (const el of this.element.querySelectorAll("[data-bxf-dir-tab]")) {
        el.addEventListener("dragover", (e) => { e.preventDefault(); el.classList.add("is-drop"); });
        el.addEventListener("dragleave", () => el.classList.remove("is-drop"));
        el.addEventListener("drop", (e) => { el.classList.remove("is-drop"); this.#dropOnTab(e, el.dataset.bxfDirTab); });
      }
      for (const el of this.element.querySelectorAll(".bxf-dir__fhead")) {
        el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this.#toggle(el.closest("[data-folder-id]").dataset.folderId, 0); } });
      }
      this.#panels?.refresh();
    }

    _onClose(options) { this.#panels?.closeAll(); super._onClose?.(options); }

    // Main and tabs keep Foundry's rules but never offer to be deleted, removed or moved (R6, I4).
    _getFolderContextOptions() {
      const options = super._getFolderContextOptions();
      const special = (header) => roleOf(env.game.folders.get(header.closest("[data-folder-id]")?.dataset.folderId)?._source.flags?.[MODULE_ID]?.directory, "Item");
      return options.map((o) => (["FOLDER.Remove", "FOLDER.Delete"].includes(o.label) ? { ...o, visible: (h) => env.game.user.isGM && !special(h) } : o));
    }

    // New items and folders land where the user is looking (R7, R46): the open tab, or Main.
    _onCreateEntry(event, target) {
      event.stopPropagation();
      const folderId = target.closest("[data-folder-id]")?.dataset.folderId ?? dropFolder(this.#ix(), { tab: this.s.tab, create: true });
      return this.#create(folderId);
    }
    _onCreateFolder(event, target) {
      event.stopPropagation();
      const folderId = target.closest("[data-folder-id]")?.dataset.folderId ?? (this.s.tab !== MAIN_TAB ? this.s.tab : null);
      return this.#createFolder(folderId);
    }
    async #create(folderId) {
      if (this.s.segment === "effects" && effects) {
        const item = await effects.create(L("BUXA.Fx.NewName"), { folder: folderId });
        if (item) openEffectEditor(item);
        return item;
      }
      return this.documentClass.createDialog({ folder: folderId ?? null }, {}, { position: { width: 320 } });
    }
    #createFolder(folderId) {
      return env.Folder.implementation.createDialog({ folder: folderId ?? null, type: "Item" }, {}, {});
    }

    // Drops on blank space go to the open tab, or Main (R9); folders keep Foundry's own move with Buxa's guards.
    async _handleDroppedEntry(target, data) {
      if (target) return super._handleDroppedEntry(target, data);
      const entry = await this._getDroppedEntryFromData(data);
      if (!entry) return undefined;
      return this.#moveEntry(entry, dropFolder(this.#ix(), { tab: this.s.tab }));
    }
    async _handleDroppedFolder(target, data) {
      const folder = await env.foundry.utils.fromUuid(data.uuid);
      if (folder?.type === "Item" && folder.pack == null) {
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
      if (data?.type !== "Item") return;
      const entry = await this._getDroppedEntryFromData(data);
      if (entry) await this.#moveEntry(entry, to);
    }

    async #renameTab(tabId) {
      const tab = env.game.folders.get(tabId);
      if (!tab) return;
      const { DialogV2 } = env.foundry.applications.api;
      const name = await DialogV2.prompt({
        window: { title: L("BUXA.Dir.RenameTab") }, classes: ["bxf", "bxf-dialog"],
        content: `<input type="text" name="name" maxlength="32" autofocus>`,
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
        const res = await gateway.update(env.game.items.get(id), { folder: null }, { context: { action: "directory-tab-delete" } });
        if (!res.ok) return notices.warn(F("BUXA.Dir.Why.move", { name: env.game.items.get(id)?.name ?? id }));
      }
      if (env.game.items.contents.some((i) => i._source.folder === tabId) || env.game.folders.contents.some((f) => f._source.folder === tabId)) return notices.warn(L("BUXA.Dir.Why.notEmpty"));
      await tab.delete();
      if (this.s.tab === tabId) { this.s.tab = MAIN_TAB; this.#remember(); }
      this.render();
    }

    /** Show one segment (the Effects list now lives here; board 20). */
    showSegment(segment) {
      this.s.segment = segment === "effects" ? "effects" : "items";
      this.s.query = "";
      this.#panels?.closeAll();
      this.#remember();
      return this.render();
    }

    #toggle(folderId, depth) {
      this.#panels?.toggle(folderId, depth);
      this.render({ parts: ["directory"] });
    }

    static #segment(_e, el) { this.s.segment = el.dataset.segment; this.s.query = ""; this.#panels?.closeAll(); this.#remember(); this.render(); }
    static #sort() { this.s.sort = SORTS[(SORTS.indexOf(this.s.sort) + 1) % SORTS.length]; this.#remember(); this.render(); }
    static #tab(_e, el) { this.s.tab = el.dataset.tab; this.#panels?.closeAll(); this.#remember(); this.render({ parts: ["directory", "footer"] }); }
    static #openFolder(_e, el) { this.#toggle(el.closest("[data-folder-id]").dataset.folderId, 0); }
    static async #addTab() {
      if (!env.game.user.isGM) return;
      const ix = this.#ix();
      const tab = await env.Folder.implementation.create({ name: nextTabName(ix), type: "Item", sorting: "m", sort: (ix.tabs.at(-1)?.sort ?? 0) + 1, flags: { [MODULE_ID]: { directory: roleFlag("tab", "Item") } } });
      if (tab) { this.s.tab = tab.id; this.#remember(); this.render(); }
    }
  }

  return BuxaItemDirectory;
}

/** Active GM: make sure the Item directory has its Main folder (R6). Never adopts a folder by its name. */
export async function ensureMainFolder(env, type = "Item") {
  if (!env.game.user.isActiveGM) return null;
  const folders = env.game.folders.contents.filter((f) => f.type === type);
  const ix = indexFolders(folders.map((f) => ({ id: f.id, name: f.name, parent: f._source.folder ?? null, type: f.type, sort: f.sort ?? 0, flag: f._source.flags?.[MODULE_ID]?.directory })), type);
  if (ix.main) return ix.main;
  if (folders.some((f) => f.name === "Main")) notices.info(env.game.i18n.localize("BUXA.Dir.MainNameTaken"));
  return env.Folder.implementation.create({ name: "Main", type, color: "#c63d45", sorting: "m", sort: -1, flags: { [MODULE_ID]: { directory: roleFlag("main", type) } } });
}
