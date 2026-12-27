import { readMaps } from "../../core/mapping/build.mjs";
import { findText, floorGroups, matches } from "../../core/scene/map-index.mjs";
import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { onEscape } from "../base/escape-stack.mjs";
import { sceneEntries } from "../mapping/mapping.mjs";

/**
 * The maps index (docs/MAPS_INDEX_AND_ATLAS_PLAN.md): Foundry's scene navigation as one row of maps, side by side, with the
 * floors of the map on screen under it. Dragging into order, the right-click menu, the hooks and what players may see all stay
 * Foundry's. `expanded` is the list of every map, opened by the arrow.
 * Verified V14: SceneNavigation (client/applications/ui/scene-navigation.mjs), one root part, `expanded` is a class on the element.
 */
export function createMapIndexClass(Base, { env }) {
  return class BuxaSceneNavigation extends Base {
    static DEFAULT_OPTIONS = { classes: ["bxf", "bxf-nav"] };
    static PARTS = { scenes: { root: true, template: `${TEMPLATE_ROOT}/ui/map-index.hbs`, scrollable: [".bxf-nav__all > menu"] } };

    #query = "";
    #shut = null;

    async _prepareContext(options) {
      const { scenes } = await super._prepareContext(options), game = env.game, gm = game.user.isGM;
      const seen = [scenes.viewed, ...scenes.active, ...scenes.inactive].filter(Boolean);
      const scene = scenes.viewed ? game.scenes.get(scenes.viewed.id) : null;
      const groups = scene ? floorGroups(scenes.levels, readMaps(scene._source), env.canvas?.level?.id) : [];
      const row = (c, s = game.scenes.get(c.id)) => ({ ...c, folder: s?.folder?.name ?? "", hidden: gm && !c.active && s?.ownership?.default === 0, find: findText(c.name, s?.name, s?.folder?.name) });
      // Always in the order the GM dragged them into: a tab never jumps because it was clicked. Floors show their own players.
      const tabs = seen.map((c) => ({ ...row(c), pips: c.isView && groups.length ? null : c.users })).sort((a, b) => a.navOrder - b.navOrder);
      // The GM reaches every scene from the list, also those not kept in the row.
      const kept = new Set(seen.map((c) => c.id));
      const rest = gm ? game.scenes.filter((s) => !kept.has(s.id)).map((s) => row({ id: s.id, name: s.navName || s.name, navOrder: 0 }, s)).sort((a, b) => a.folder.localeCompare(b.folder) || a.name.localeCompare(b.name)) : [];
      return { scenes, tabs, all: [...tabs, ...rest], groups };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const el = this.element;
      el.addEventListener("input", (e) => { if (e.target.matches("[data-bxf-map-find]")) { this.#query = e.target.value; this.#filter(); } });
      el.addEventListener("keydown", (e) => this.#key(e));
      el.addEventListener("click", (e) => { if (e.target.closest(".bxf-nav__all .scene")) this.toggleExpanded(false); });
      new env.ResizeObserver(() => this.#fit()).observe(el);
    }

    async _onRender(context, options) {
      await super._onRender(context, options);
      this.#mark();
      this.#fit();
      const box = this.element.querySelector("[data-bxf-map-find]");
      if (box.value !== this.#query) box.value = this.#query;
      this.#filter();
    }

    /** One row only. What does not fit is in the list, but never the map on screen or one with players on it. */
    #fit() {
      const row = this.element.querySelector(".bxf-nav__tabs"), tabs = [...(row?.children ?? [])];
      if (!tabs.length) return;
      for (const t of tabs) t.style.order = "";
      const out = (t) => t.offsetTop > row.offsetTop + 4;
      for (const t of [tabs.find((x) => x.matches(".view")), tabs.find((x) => x.matches(".is-active")), ...tabs.filter((x) => x.querySelector(".bxf-nav__pips"))]) if (t && out(t)) t.style.order = "-1";
      this.element.querySelector(".bxf-nav__open").hidden = !env.game.user.isGM && !tabs.some(out);
    }

    #filter() {
      const q = this.#query.trim(), rows = [...this.element.querySelectorAll(".bxf-nav__all .scene")];
      for (const li of rows) li.hidden = !matches(li.dataset.find, q);
      this.element.querySelector(".bxf-nav__all > p").hidden = rows.some((li) => !li.hidden);
    }

    #key(e) {
      if (e.target.matches("[data-bxf-map-find]")) {
        if (e.key === "Enter") this.element.querySelector(".bxf-nav__all .scene:not([hidden])")?.click();
        else if (e.key === "Escape") { if (this.#query) { this.#query = e.target.value = ""; this.#filter(); } else this.toggleExpanded(false); }
        else return;
      } else if (e.key === "Enter" && e.target.matches("[role=button]")) e.target.click();
      else return;
      e.preventDefault();
      e.stopPropagation();
    }

    #mark() {
      this.element.classList.toggle("expanded", Boolean(this.#shut));
      this.element.querySelector(".bxf-nav__open").setAttribute("aria-expanded", String(Boolean(this.#shut)));
    }

    /** Foundry's own only flips the class. */
    toggleExpanded(expanded) {
      const on = expanded ?? !this.#shut, doc = env.document;
      if (on === Boolean(this.#shut)) return;
      if (on) {
        const away = (e) => { if (!e.target.closest?.(".bxf-nav__all, .bxf-nav__open, #context-menu")) this.toggleExpanded(false); };
        const off = onEscape(() => { this.toggleExpanded(false); return true; });
        doc.addEventListener("pointerdown", away, true);
        this.#shut = () => { doc.removeEventListener("pointerdown", away, true); off(); };
        this.#mark();
        this.element.querySelector("[data-bxf-map-find]").focus();
      } else {
        this.#shut();
        this.#shut = null;
        this.#query = "";
        const box = this.element.querySelector("[data-bxf-map-find]");
        box.value = "";
        box.blur();
        this.#filter();
        this.#mark();
      }
      env.Hooks.callAll("collapseSceneNavigation", this, !on);
    }

    /** The same entries, plus the map editor. */
    _getContextMenuOptions() {
      const docOf = (li) => env.game.scenes.get(li?.dataset?.sceneId), [edit] = sceneEntries(env)(docOf, (d) => [d]);
      return [...super._getContextMenuOptions(), { ...edit, visible: (li) => edit.visible(li) }];
    }
  };
}
