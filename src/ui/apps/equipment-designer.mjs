import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { openPopover } from "../base/popover.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { deepClone, deepEqual } from "../../core/deep.mjs";
import { defaultEquipmentLayout, emptyEquipmentLayout, normalizeEquipmentLayout, SLOT_TYPES } from "../../core/equipment/layout.mjs";
import { addSlot, moveSlot, editSlot, copySlot, deleteSlot, addTab, editTab, deleteTab } from "../../core/equipment/designer.mjs";
import { aroundCharacter } from "../../core/equipment/around.mjs";
import { measureArt, sheetArtView } from "../sheets/sheet-frame.mjs";
import { buildDesignerView, DESIGN_CELL } from "./equipment-designer-context.mjs";

/**
 * Equipment layout designer (GM; spec equipment R1-R3, R28, R31-R34; design m5/Designer).
 * Works on a draft: drag slots (snap on: cells, off: 1/20 cells), add from the palette, edit in the side panel,
 * right-click a slot for Colour / Copy / Delete. Nothing is saved until Apply; the selection survives redraws.
 * deps: { registry, env }
 */
export function createEquipmentDesignerClass({ api }, BuxaAppMixin, { registry, env }) {
  const { HandlebarsApplicationMixin, ApplicationV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);

  return class BuxaEquipmentDesigner extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      id: "bxf-equipment-designer",
      classes: ["bxf", "bxf-equipment-designer"],
      window: { title: "BUXA.EqD.Title", resizable: true },
      position: { width: 1180, height: 720 }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/equipment-designer.hbs`, scrollable: [".bxf-eqd__stage", ".bxf-eqd__types", ".bxf-eqd__side"] } };

    // Board 81: "equipment" (characters) or "partyEquipment"; each keeps its unsaved draft while you switch.
    which = "equipment";
    stash = {};
    saved = deepClone(registry.get("equipment"));
    draft = deepClone(this.saved);
    tab = this.draft.tabs[0]?.id;
    selected = null;
    copying = null;
    errors = [];

    /** The character whose sheet opened it: its picture stands behind the slots, as on the sheet. */
    who = null;
    static openFor(actor, tab = null) {
      const app = env.foundry.applications.instances.get("bxf-equipment-designer") ?? new this();
      app.who = actor;
      if (tab && app.which === "equipment" && app.draft.tabs.some((t) => t.id === tab)) app.tab = tab;
      return app.render(true);
    }

    get bxfStateKey() { return "equipment-designer"; }

    /** Inside the Buxa settings window its bar saves both layouts (settings-embed). */
    #unsaved() { return [[this.which, this], ...Object.entries(this.stash).filter(([k]) => k !== this.which)].filter(([, s]) => !deepEqual(s.draft, s.saved)).map(([k]) => k); }
    get bxfDirty() { return this.#unsaved().length > 0; }
    get bxfProblems() { return this.errors.map((text) => ({ sec: "equipment-all", path: null, text })); }
    async bxfSave() {
      for (const key of this.#unsaved()) {
        this.#switchLayout(key);
        await this.#apply();
        if (this.errors.length) return false;
      }
      return true;
    }
    async bxfDiscard() {
      Object.assign(this, { stash: {}, draft: deepClone(this.saved), selected: null, copying: null, errors: [] });
      if (!this.draft.tabs.some((t) => t.id === this.tab)) this.tab = this.draft.tabs[0]?.id;
      await this.render({ parts: ["body"] });
    }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      return { ...context, who: this.which === "equipment" && this.who ? sheetArtView(this.who).gear : null, ...buildDesignerView({ which: this.which === "partyEquipment" ? "party" : "character", draft: this.draft, tab: this.tab, selected: this.selected, copying: this.copying, errors: this.errors, dirty: !deepEqual(this.draft, this.saved) }, { localize: L, format: F }) };
    }

    #set(next, { select } = {}) {
      if (next !== this.draft) this.draft = next;
      if (select !== undefined) this.selected = select;
      this.errors = [];
      this.render({ parts: ["body"] });
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const sc = this.bxfScope;
      const root = this.element;
      sc.listen(root, "click", (e) => this.#onClick(e));
      sc.listen(root, "change", (e) => this.#onField(e.target));
      sc.listen(root, "input", (e) => { if (e.target.type === "range") this.#onField(e.target); });
      sc.listen(root, "contextmenu", (e) => {
        const el = e.target.closest?.("[data-d-slot]");
        if (this.copying) { e.preventDefault(); this.copying = null; return this.render({ parts: ["body"] }); }
        if (!el) return;
        e.preventDefault();
        this.selected = el.dataset.dSlot;
        this.#menu(el);
      });
      sc.listen(root, "keydown", (e) => {
        if (e.key === "Escape" && this.copying) { e.stopPropagation(); this.copying = null; this.render({ parts: ["body"] }); }
        if (e.key === "Delete" && this.selected && !e.target.matches?.("input, select")) this.#set(deleteSlot(this.draft, this.selected), { select: null });
      }, true);
      sc.listen(root, "pointerdown", (e) => this.#dragStart(e));
    }

    _onRender(context, options) {
      super._onRender?.(context, options);
      measureArt(this.element.querySelector(".bxf-eqd__who img"));
    }

    // ---------- dragging a slot

    #dragStart(e) {
      const el = e.target.closest?.("[data-d-slot]");
      if (e.button !== 0 || !el || this.copying) return;
      const id = el.dataset.dSlot;
      const slot = this.draft.slots.find((s) => s.id === id);
      if (!slot) return;
      if (this.selected !== id) { this.selected = id; this.element.querySelectorAll(".bxf-eqd__slot.is-sel").forEach((x) => x.classList.remove("is-sel")); el.classList.add("is-sel"); }
      const start = { x: e.clientX, y: e.clientY, sx: slot.x, sy: slot.y };
      const doc = this.element.ownerDocument;
      let moved = false;
      const move = (ev) => {
        const dx = (ev.clientX - start.x) / DESIGN_CELL;
        const dy = (ev.clientY - start.y) / DESIGN_CELL;
        if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 4) return;
        moved = true;
        el.classList.add("is-dragging");
        const step = this.draft.snap ? 1 : 0.05;
        el.style.left = `${Math.round(Math.max(0, start.sx + dx) / step) * step * DESIGN_CELL}px`;
        el.style.top = `${Math.round(Math.max(0, start.sy + dy) / step) * step * DESIGN_CELL}px`;
      };
      const up = (ev) => {
        doc.removeEventListener("pointermove", move);
        if (!moved) return this.render({ parts: ["body"] });
        this.#set(moveSlot(this.draft, id, start.sx + (ev.clientX - start.x) / DESIGN_CELL, start.sy + (ev.clientY - start.y) / DESIGN_CELL));
      };
      doc.addEventListener("pointermove", move);
      doc.addEventListener("pointerup", up, { once: true });
    }

    // ---------- clicks and fields

    async #onClick(e) {
      const t = e.target;
      const add = t.closest?.("[data-d-add]");
      if (add) { const r = addSlot(this.draft, add.dataset.dAdd, this.tab); return r.id && this.#set(r.layout, { select: r.id }); }
      const forBtn = t.closest?.("[data-d-layout]");
      if (forBtn) return this.#switchLayout(forBtn.dataset.dLayout === "party" ? "partyEquipment" : "equipment");
      const tabBtn = t.closest?.("[data-d-tab]");
      if (tabBtn) { this.tab = tabBtn.dataset.dTab; this.selected = null; return this.render({ parts: ["body"] }); }
      const art = t.closest?.("[data-d-art]");
      if (art) return this.#set({ ...deepClone(this.draft), art: art.dataset.dArt });
      const size = t.closest?.("[data-d-size]");
      if (size && this.selected) return this.#set(editSlot(this.draft, this.selected, { size: size.dataset.dSize }));
      const grid = t.closest?.("[data-d-grid]");
      if (grid && this.copying) {
        const r = grid.getBoundingClientRect();
        const c = copySlot(this.draft, this.copying, (e.clientX - r.left) / DESIGN_CELL, (e.clientY - r.top) / DESIGN_CELL);
        this.copying = null;
        return c.id && this.#set(c.layout, { select: c.id });
      }
      if (grid && !t.closest("[data-d-slot]") && this.selected) { this.selected = null; return this.render({ parts: ["body"] }); }
      const act = t.closest?.("[data-d]")?.dataset.d;
      switch (act) {
        case "addTab": { const r = addTab(this.draft, L("BUXA.EqD.Tab")); if (r.id) { this.tab = r.id; this.#set(r.layout, { select: null }); } break; }
        case "deleteTab": return this.#deleteTab();
        case "around": return this.#set(aroundCharacter(this.draft, this.tab));
        case "copy": this.copying = this.selected; return this.render({ parts: ["body"] });
        case "delete": return this.#set(deleteSlot(this.draft, this.selected), { select: null });
        // The slot / tab is the one clicked, even if another is selected while the picker is open.
        case "slotBg": { const id = this.selected; const p = await pickImage({ current: this.draft.slots.find((s) => s.id === id)?.bg ?? "", allowNone: true }); if (p !== null) this.#set(editSlot(this.draft, id, { bg: p })); break; }
        case "tabBg": { const tab = this.tab; const p = await pickImage({ current: this.draft.tabs.find((x) => x.id === tab)?.bg ?? "", allowNone: true }); if (p !== null) this.#set(editTab(this.draft, tab, { bg: p })); break; }
        case "reset": return this.#reset();
        case "cancel": this.draft = deepClone(this.saved); return this.close();
        case "apply": return this.#apply();
      }
    }

    #onField(el) {
      const f = el.dataset?.dField;
      if (!f) return;
      const v = el.type === "checkbox" ? el.checked : el.type === "number" || el.type === "range" ? Math.round(Number(el.value)) : el.value;
      if (f === "snap") return this.#set({ ...deepClone(this.draft), snap: v });
      if (f === "fade") return this.#set({ ...deepClone(this.draft), fade: v });
      const [scope, key] = f.split(".");
      if (scope === "slot" && this.selected) {
        const patch = { [key]: v };
        // A new type brings its default size and weapon sets, as the palette would.
        if (key === "type" && SLOT_TYPES[v]) Object.assign(patch, { size: SLOT_TYPES[v].size, capacity: SLOT_TYPES[v].capacity });
        if (key === "capacity") patch.capacity = Math.max(1, Math.min(12, v || 1));
        return this.#set(editSlot(this.draft, this.selected, patch));
      }
      if (scope === "tab") return this.#set(editTab(this.draft, this.tab, { [key]: v }));
    }

    async #menu(el) {
      const html = await env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/actor/inv-menu.hbs`, {
        entries: [{ key: "colour", label: L("BUXA.EqD.Colour") }, { key: "copy", label: L("BUXA.EqD.Copy"), detail: L("BUXA.EqD.CopyDetail") }, { key: "delete", label: L("BUXA.EqD.Delete"), danger: true }]
      });
      await this.render({ parts: ["body"] });
      const anchor = this.element.querySelector(`[data-d-slot="${CSS.escape(this.selected)}"]`) ?? el;
      openPopover(this.element, anchor, html, {
        scope: this.bxfScope, className: "bxf-pop--menu",
        onClick: (b, close) => {
          close();
          const k = b.dataset.pop;
          if (k === "colour") this.element.querySelector("input[type=color][data-d-field='slot.color']")?.click();
          if (k === "copy") { this.copying = this.selected; this.render({ parts: ["body"] }); }
          if (k === "delete") this.#set(deleteSlot(this.draft, this.selected), { select: null });
        }
      });
    }

    async #deleteTab() {
      const has = this.draft.slots.some((s) => s.tab === this.tab);
      if (has) {
        const ok = await env.foundry.applications.api.DialogV2.confirm({
          window: { title: L("BUXA.EqD.DeleteTab") }, classes: ["bxf", "bxf-dialog"],
          content: `<p>${L("BUXA.EqD.DeleteTabText")}</p>`, yes: { label: L("BUXA.EqD.Delete"), icon: "" }, no: { label: L("BUXA.Common.Cancel"), icon: "" }
        });
        if (!ok) return;
      }
      const next = deleteTab(this.draft, this.tab);
      this.tab = next.tabs[0]?.id;
      this.#set(next, { select: null });
    }

    #switchLayout(key) {
      if (key === this.which) return;
      this.stash[this.which] = { saved: this.saved, draft: this.draft, tab: this.tab };
      const next = this.stash[key] ?? { saved: deepClone(registry.get(key)), draft: null, tab: null };
      this.which = key;
      this.saved = next.saved;
      this.draft = next.draft ?? deepClone(next.saved);
      this.tab = next.tab ?? this.draft.tabs[0]?.id;
      this.selected = null;
      this.copying = null;
      this.errors = [];
      this.render({ parts: ["body"] });
    }

    async #reset() {
      const ok = await env.foundry.applications.api.DialogV2.confirm({
        window: { title: L("BUXA.EqD.Reset") }, classes: ["bxf", "bxf-dialog"],
        content: `<p>${L("BUXA.EqD.ResetText")}</p>`, yes: { label: L("BUXA.EqD.Reset"), icon: "" }, no: { label: L("BUXA.Common.Cancel"), icon: "" }
      });
      if (!ok) return;
      const next = this.which === "partyEquipment" ? emptyEquipmentLayout() : defaultEquipmentLayout();
      this.tab = next.tabs[0].id;
      this.#set(next, { select: null });
    }

    async #apply() {
      const { value, errors } = normalizeEquipmentLayout(this.draft);
      // In words: "CHESTPLATE · label: up to 40 characters" instead of "slots.3.label: …".
      this.errors = errors.map((e) => {
        const m = /^(slots|tabs)\.(\d+)(?:\.(\w+))?: (.*)$/.exec(e);
        if (!m) return e;
        const owner = m[1] === "slots" ? this.draft.slots[Number(m[2])]?.label || this.draft.slots[Number(m[2])]?.id : this.draft.tabs[Number(m[2])]?.label;
        const field = m[3] ? env.game.i18n.localize(`BUXA.EqD.Field.${m[3]}`) : "";
        return `${owner ?? m[1]}${field ? ` · ${field}` : ""}: ${m[4]}`;
      });
      if (errors.length) return this.render({ parts: ["body"] });
      const res = await registry.set(this.which, value);
      if (!res.ok) return notices.error(L("BUXA.PS.SaveFailed"));
      this.saved = deepClone(value);
      this.draft = deepClone(value);
      notices.info(L("BUXA.EqD.Saved"));
      for (const app of env.foundry.applications.instances.values()) if (app.actor && app.rendered && app.element?.querySelector?.("[data-bxf-eq]")) app.render();
      this.render({ parts: ["body"] });
    }
  };
}
