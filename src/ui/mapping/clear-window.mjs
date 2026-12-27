import { CLEAR_KINDS } from "../../core/mapping/clear.mjs";
import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";

/**
 * Clear a scene (owner 2026-12-26): pick lights, doors, windows or walls, all of them go at once, Undo puts them back.
 * Several scenes at once from the Scenes list. deps: { env, clearer (services/map-clear) }
 */
export function createMapClearClass({ api }, BuxaAppMixin, { env, clearer }) {
  const { ApplicationV2, HandlebarsApplicationMixin } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);

  return class MapClear extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      id: "bxf-map-clear",
      classes: ["bxf", "bxf-new-window", "bxf-map"],
      tag: "div",
      window: { resizable: false },
      position: { width: 380, height: "auto" },
      actions: { bxfClearPick: MapClear.#pick, bxfClearLeave: MapClear.#leave, bxfClearGo: MapClear.#go, bxfClearUndo: MapClear.#undo }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/mapping/clear.hbs` } };

    d = { kinds: new Set(), mapId: "", leave: "wall", undo: null, busy: false };
    constructor(scenes, options) { super(options); this.scenes = scenes; }
    get title() { return this.scenes.length === 1 ? F("BUXA.Mapping.Clear.Title", { name: this.scenes[0].name }) : F("BUXA.Mapping.Clear.Many", { n: this.scenes.length }); }

    async _prepareContext() {
      const d = this.d;
      const n = clearer.count(this.scenes, d.mapId || null);
      for (const k of d.kinds) if (!n[k]) d.kinds.delete(k);
      const maps = this.scenes.length === 1 ? clearer.maps(this.scenes[0]) : [];
      const sum = [...d.kinds].reduce((s, k) => s + n[k], 0);
      return { c: {
        maps: maps.length > 1 ? [{ id: "", name: L("BUXA.Mapping.Clear.AllMaps"), on: !d.mapId }, ...maps.map((m) => ({ id: m.id, name: m.name, on: m.id === d.mapId }))] : null,
        rows: CLEAR_KINDS.map((k) => ({ id: k, label: L(`BUXA.Mapping.${k[0].toUpperCase()}${k.slice(1)}`), n: n[k], on: d.kinds.has(k), off: !n[k] || d.busy })),
        leave: (d.kinds.has("doors") || d.kinds.has("windows")) && !d.kinds.has("walls") ? ["wall", "gap"].map((id) => ({ id, label: L(`BUXA.Mapping.Clear.${id}`), on: id === d.leave })) : null,
        go: sum ? F("BUXA.Mapping.Clear.Go", { n: sum }) : L("BUXA.Mapping.Clear.GoNone"), off: !sum || d.busy, undo: Boolean(d.undo) && !d.busy
      } };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      this.bxfScope.listen(this.element, "change", (e) => { if (e.target.name === "map") { this.d.mapId = e.target.value; this.render(); } });
    }

    static #pick(_e, el) { const k = el.dataset.value; if (!this.d.kinds.delete(k)) this.d.kinds.add(k); this.render(); }
    static #leave(_e, el) { this.d.leave = el.dataset.value; this.render(); }
    async #work(job) {
      if (this.d.busy) return;
      this.d.busy = true;
      await this.render();
      try { await job(); }
      catch (error) { console.error("Buxa | clearing a map failed", error); notices.warn(L("BUXA.Mapping.Clear.Failed")); }
      this.d.busy = false;
      if (this.rendered) await this.render();
    }
    static #go() {
      return this.#work(async () => {
        const res = await clearer.clear(this.scenes.filter((s) => env.game.scenes.has(s.id)), { kinds: new Set(this.d.kinds), mapId: this.d.mapId || null, leave: this.d.leave });
        this.d.undo = res.undo ?? this.d.undo;
        if (res.ok) this.d.kinds.clear(); else notices.warn(L("BUXA.Mapping.Clear.Failed"));
      });
    }
    static #undo() { return this.#work(async () => { const undo = this.d.undo; await undo(); this.d.undo = null; }); }

    static open(scenes) { return scenes.length ? new MapClear(scenes).render({ force: true }) : null; }
  };
}
