import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { createFolderViewClass } from "./folder-view.mjs";
import { notices } from "../base/notices.mjs";
import { RARITIES } from "../../core/rarity.mjs";
import { indexFolders, folderChoices, descendants, roleOf, canMoveFolder } from "../../core/directory/model.mjs";
import { readFolderKind, folderKindFlag, RARITY_TYPES } from "../../core/directory/folder-kind.mjs";

/**
 * Buxa's folder window (owner 2026-12-12): replaces Foundry's Create / Edit Folder. Name, colour, kind (plain or
 * rarity), where it sits, how it sorts, and for rarity folders: group by type too, highest or lowest rarity first.
 * open({ type, parent?, folder? }): a new folder in `parent`, or edit `folder`.
 */
export function createFolderWindowClass({ api }, BuxaAppMixin, { env, gateway }) {
  const { ApplicationV2, HandlebarsApplicationMixin } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const hexOf = (c) => (/^#[0-9a-f]{6}$/i.test(String(c ?? "")) ? String(c).toLowerCase() : "");

  class FolderWindow extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-new-window", "bxf-folder-window"],
      tag: "div",
      window: { resizable: false },
      position: { width: 480, height: "auto" },
      actions: { bxfFwKind: FolderWindow.#kind, bxfFwSort: FolderWindow.#sort, bxfFwOrder: FolderWindow.#order, bxfFwColor: FolderWindow.#color, bxfFwSave: FolderWindow.#save }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/directory/folder-window.hbs` } };

    constructor(options) {
      super(options);
      const f = options.folder ? env.game.folders.get(options.folder) : null;
      const k = readFolderKind(f?._source.flags?.[MODULE_ID]?.folder);
      this.folder = f;
      this.d = {
        type: f?.type ?? options.type ?? "Item", name: f?.name ?? "", color: hexOf(f?.color?.css ?? f?._source.color),
        parent: f ? f._source.folder ?? null : options.parent ?? null, sorting: f?.sorting ?? "a", ...k
      };
    }
    get title() { return this.folder ? F("BUXA.Fw.EditTitle", { name: this.folder.name }) : L("BUXA.Fw.NewTitle"); }

    #ix() {
      const all = env.game.folders.contents.filter((x) => x.type === this.d.type);
      return indexFolders(all.map((x) => ({ id: x.id, name: x.name, parent: x._source.folder ?? null, type: x.type, sort: x.sort ?? 0, flag: x._source.flags?.[MODULE_ID]?.directory })), this.d.type);
    }

    async _prepareContext() {
      const d = this.d;
      const ix = this.#ix();
      const max = env.CONFIG?.[d.type]?.collection?.instance?.maxFolderDepth ?? env.CONST?.FOLDER_MAX_DEPTH ?? 4;
      // Not inside itself or its own subfolders, and never deeper than Foundry allows.
      const own = this.folder ? new Set([this.folder.id, ...descendants(ix, [], this.folder.id).folders.map((x) => x.id)]) : new Set();
      const where = folderChoices(ix).filter((c) => !own.has(c.id) && (c.path ? c.path.split(" / ").length + 1 : 1) < max)
        .map((c) => ({ id: c.id, label: c.path ? `${c.path} / ${c.name}` : (ix.main?.id === c.id ? L("BUXA.Dir.Main") : c.name), on: c.id === d.parent }));
      const css = env.getComputedStyle?.(env.document.documentElement);
      const swatch = (r) => hexOf(css?.getPropertyValue(`--bxf-rarity-${r}`).trim()) || "";
      const rarityOk = RARITY_TYPES.includes(d.type);
      return { w: {
        name: d.name, placeholder: L("BUXA.Fw.NamePlaceholder"), color: d.color || "#000000", hasColor: Boolean(d.color),
        // Quick colours: the rarity colours, read from the theme when the window draws.
        swatches: RARITIES.map((r) => ({ value: swatch(r === "secret" ? "secret-edge" : r), label: L(`BUXA.Rarity.${r}`) })).filter((s) => s.value).map((s) => ({ ...s, on: s.value === d.color })),
        kinds: rarityOk ? ["plain", "rarity"].map((id) => ({ id, label: L(`BUXA.Fw.Kind.${id}`), on: d.kind === id })) : null,
        kindSay: rarityOk ? L(`BUXA.Fw.KindSay.${d.kind}.${d.type}`) : "",
        rarity: rarityOk && d.kind === "rarity" ? {
          byType: d.byType, byTypeOk: d.type === "Item",
          orders: ["high", "low"].map((id) => ({ id, label: L(`BUXA.Fw.Order.${d.type}.${id}`), on: d.order === id }))
        } : null,
        sorts: [{ id: "a", label: L("BUXA.Fw.Sort.a") }, { id: "m", label: L("BUXA.Fw.Sort.m") }].map((s) => ({ ...s, on: d.sorting === s.id })),
        where: [{ id: "", label: L("BUXA.Fw.Top"), on: !d.parent }, ...where],
        primary: L(this.folder ? "BUXA.Fw.Save" : "BUXA.Fw.Create")
      } };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      this.bxfScope.listen(this.element, "input", (e) => {
        if (e.target.name === "name") this.d.name = e.target.value;
        if (e.target.name === "color") { this.d.color = hexOf(e.target.value); this.#markSwatches(); }
      });
      this.bxfScope.listen(this.element, "change", (e) => {
        if (e.target.name === "parent") this.d.parent = e.target.value || null;
        if (e.target.name === "byType") this.d.byType = e.target.checked;
      });
      this.bxfScope.listen(this.element, "submit", (e) => { e.preventDefault(); this.#commit(); });
    }
    #markSwatches() { for (const b of this.element?.querySelectorAll("[data-action=bxfFwColor]") ?? []) b.classList.toggle("is-on", b.dataset.value === this.d.color); }
    #redraw() { const i = this.element?.querySelector("input[name=name]"); if (i) this.d.name = i.value; return this.render(); }

    static #kind(_e, el) { this.d.kind = el.dataset.value; this.#redraw(); }
    static #sort(_e, el) { this.d.sorting = el.dataset.value; this.#redraw(); }
    static #order(_e, el) { this.d.order = el.dataset.value; this.#redraw(); }
    static #color(_e, el) { this.d.color = this.d.color === el.dataset.value ? "" : el.dataset.value; this.#redraw(); }
    static #save(e) { e.preventDefault(); return this.#commit(); }

    #busy = false;
    async #commit() {
      if (this.#busy) return null;
      this.#busy = true;
      try {
        const d = this.d;
        const name = (this.element?.querySelector("input[name=name]")?.value ?? d.name).trim() || L("BUXA.Fw.DefaultName");
        const kind = folderKindFlag(d);
        const data = { name, color: d.color || null, sorting: d.sorting, folder: d.parent ?? null };
        if (this.folder) {
          // Main and tabs stay where they are (directory R6).
          if (roleOf(this.folder._source.flags?.[MODULE_ID]?.directory, d.type)) delete data.folder;
          else if ((this.folder._source.folder ?? null) !== data.folder) {
            const check = canMoveFolder(this.#ix(), this.folder.id, data.folder, { maxDepth: env.CONST?.FOLDER_MAX_DEPTH ?? 4 });
            if (!check.ok) { notices.warn(L(`BUXA.Dir.Why.${check.reason}`)); return null; }
          }
          const res = await gateway.update(this.folder, data, { context: { action: "folder-edit" } });
          // A plain folder keeps no Buxa data (undefined removes the flag).
          const res2 = res.ok ? await gateway.updateFlag(this.folder, "folder", () => kind ?? undefined, { context: { action: "folder-kind" } }) : res;
          if (!res2.ok) { notices.warn(F("BUXA.Dir.Why.move", { name })); return null; }
        } else {
          await env.Folder.implementation.create({ ...data, type: d.type, ...(kind ? { flags: { [MODULE_ID]: { folder: kind } } } : {}) });
        }
        await this.close();
        return true;
      } catch (error) {
        console.error("Buxa | folder could not be saved", error);
        notices.warn(L("BUXA.Fw.Failed"));
        return null;
      } finally { this.#busy = false; }
    }

    static open(o = {}) { return new FolderWindow(o).render({ force: true }); }
  }
  // The same folders as movable windows (owner 2026-12-26).
  FolderWindow.View = createFolderViewClass({ api }, BuxaAppMixin, { env });
  return FolderWindow;
}
