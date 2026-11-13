import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { deepClone } from "../../core/deep.mjs";
import { SLOT_SIZES } from "../../core/equipment/layout.mjs";
import { ADJ_DEFAULT } from "../../core/equipment/art.mjs";
import { buildArtEditorView, ART_BIG_CELL } from "./equip-art-context.mjs";

/**
 * Equip art editor (equipment R26, R36, R37; design m5/ArtEditor): one look per slot size for an item's picture.
 * Pick a size; drag the picture to move it, the corner to zoom (25–400 %), the dot to turn (Shift: 15° steps), or
 * type the numbers. Apply hands the new `equipArt` back to the Configure window (saved with Save changes).
 * deps: { env, worldFill() }
 */
export function createEquipArtEditor({ api }, BuxaAppMixin, { env, worldFill, worldFade = () => true }) {
  const { HandlebarsApplicationMixin, ApplicationV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  class EquipArtEditor extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      id: "bxf-equip-art-editor",
      classes: ["bxf", "bxf-equip-art-editor"],
      window: { title: "BUXA.EqArt.Window", resizable: false },
      position: { width: 760, height: "auto" }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/equip-art-editor.hbs` } };

    s = null;

    get bxfStateKey() { return "equip-art-editor"; }
    get title() { return this.s ? F("BUXA.EqArt.Title", { name: this.s.name }) : L("BUXA.EqArt.Window"); }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      return { ...context, ...buildArtEditorView(this.s, { localize: L, format: F }) };
    }

    /** The adjustment of the selected size (a copy), and a way to store one. */
    #adj() { return { ...ADJ_DEFAULT, ...(this.s.equipArt?.sizes?.[this.s.size] ?? {}) }; }
    #setAdj(adj, render = true) {
      const art = deepClone(this.s.equipArt ?? {});
      art.sizes = { ...(art.sizes ?? {}), [this.s.size]: {
        x: Math.round(clamp(adj.x, -100, 100)), y: Math.round(clamp(adj.y, -100, 100)),
        zoom: Math.round(clamp(adj.zoom, 0.25, 4) * 100) / 100, rot: Math.round(clamp(adj.rot, -180, 180))
      } };
      this.s.equipArt = art;
      if (render) this.render({ parts: ["body"] });
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const sc = this.bxfScope;
      sc.listen(this.element, "click", (e) => this.#onClick(e));
      sc.listen(this.element, "change", (e) => {
        const f = e.target.dataset?.artField;
        if (!f) return;
        const n = Number(e.target.value);
        if (!Number.isFinite(n)) return;
        const adj = this.#adj();
        adj[f] = f === "zoom" ? n / 100 : n;
        this.#setAdj(adj);
      });
      sc.listen(this.element, "pointerdown", (e) => this.#drag(e));
    }

    #onClick(e) {
      const size = e.target.closest?.("[data-art-size]")?.dataset.artSize;
      if (size) { this.s.size = size; return this.render({ parts: ["body"] }); }
      const act = e.target.closest?.("[data-art]")?.dataset.art;
      if (!act) return;
      const art = deepClone(this.s.equipArt ?? {});
      if (act === "resetSize") { if (art.sizes) delete art.sizes[this.s.size]; this.#store(art); }
      if (act === "resetAll") { delete art.sizes; this.#store(art); }
      if (act === "cancel") this.close();
      if (act === "apply") { this.s.apply(this.#tidy(deepClone(this.s.equipArt ?? {}))); this.close(); }
    }

    #store(art) { this.s.equipArt = art; this.render({ parts: ["body"] }); }
    #tidy(art) {
      if (art.sizes && !Object.keys(art.sizes).length) delete art.sizes;
      return Object.keys(art).length ? art : null;
    }

    /** Move / zoom / turn the picture in the big preview. Only the picture's style changes while dragging. */
    #drag(e) {
      const stage = e.target.closest?.("[data-art-stage]");
      if (!stage || e.button !== 0) return;
      const mode = e.target.closest("[data-art-zoom]") ? "zoom" : e.target.closest("[data-art-rot]") ? "rot" : e.target.closest("[data-art-img]") ? "move" : null;
      if (!mode) return;
      e.preventDefault();
      const r = stage.getBoundingClientRect();
      const c = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      const start = { x: e.clientX, y: e.clientY, adj: this.#adj() };
      const dist0 = Math.hypot(e.clientX - c.x, e.clientY - c.y) || 1;
      const ang0 = Math.atan2(e.clientY - c.y, e.clientX - c.x);
      const [w, h] = SLOT_SIZES[this.s.size];
      const doc = this.element.ownerDocument;
      const move = (ev) => {
        const adj = { ...start.adj };
        if (mode === "move") { adj.x += ((ev.clientX - start.x) / (w * ART_BIG_CELL)) * 100; adj.y += ((ev.clientY - start.y) / (h * ART_BIG_CELL)) * 100; }
        if (mode === "zoom") adj.zoom = start.adj.zoom * ((Math.hypot(ev.clientX - c.x, ev.clientY - c.y) || 1) / dist0);
        if (mode === "rot") {
          let rot = start.adj.rot + ((Math.atan2(ev.clientY - c.y, ev.clientX - c.x) - ang0) * 180) / Math.PI;
          rot = ((rot + 540) % 360) - 180;
          adj.rot = ev.shiftKey ? Math.round(rot / 15) * 15 : rot;
        }
        this.#setAdj(adj, false);
        this.#paint();
      };
      // Ends on release, and on a cancelled pointer too (lost capture, touch), so a drag can never stay stuck.
      const up = () => {
        doc.removeEventListener("pointermove", move);
        doc.removeEventListener("pointerup", up);
        doc.removeEventListener("pointercancel", up);
        this.render({ parts: ["body"] });
      };
      doc.addEventListener("pointermove", move);
      doc.addEventListener("pointerup", up);
      doc.addEventListener("pointercancel", up);
    }

    /** Live update of the big picture without a full redraw. */
    #paint() {
      const view = buildArtEditorView(this.s, { localize: L, format: F });
      const img = this.element.querySelector("[data-art-img]");
      if (img) img.setAttribute("style", view.big.style);
      for (const f of ["zoom", "rot", "x", "y"]) { const i = this.element.querySelector(`[data-art-field="${f}"]`); if (i) i.value = view[f]; }
    }
  }

  return {
    /** o: { name, img, equipArt, apply(equipArt | null), weaponLike } */
    open(o) {
      const app = env.foundry.applications.instances.get("bxf-equip-art-editor") ?? new EquipArtEditor();
      app.s = { name: o.name, img: o.img, color: o.color, equipArt: deepClone(o.equipArt ?? {}), size: "huge", worldFill: worldFill(), fade: worldFade(), weaponLike: o.weaponLike !== false, apply: o.apply };
      // Foundry sets a window's title only on its first render: reopened for another item, the title is passed again.
      return app.render({ force: true, window: { title: app.title } });
    }
  };
}
