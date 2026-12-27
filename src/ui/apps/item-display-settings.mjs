import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { pointerRest } from "../base/pointer-rest.mjs";
import { deepClone, deepEqual } from "../../core/deep.mjs";
import { setPath, getPath, coerce, errorsByPath } from "../../core/forms.mjs";
import { defaultItemDisplay, normalizeItemDisplay, overrideCounts } from "../../core/items/display-defaults.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { prepareItemDisplayView } from "./item-display-settings-context.mjs";

/** What Reset puts back, per section. */
const PARTS_OF = { "ids-item": ["item", "weightUnit", "treeIcons"], "ids-line": ["line"], "ids-look": ["look"], "ids-newItem": ["newItem"] };

/**
 * How items look in this world (ADR 0015; items R87-R88, R95): sections of the Buxa settings window (settings-embed).
 * A choice saves at once and redraws the open item sheets; a value that is not allowed stays in its box with the
 * reason until it is right. Items that set their own value are counted per option ("2 items differ").
 * deps: { registry, env }
 */
export function createItemDisplaySettingsClass({ api }, BuxaAppMixin, { registry, env }) {
  const { HandlebarsApplicationMixin, ApplicationV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);

  /** Every Buxa item in the world: sidebar items and items carried by actors. */
  function allRules() {
    const items = [...(env.game.items?.contents ?? [])];
    for (const actor of env.game.actors?.contents ?? []) items.push(...actor.items.contents);
    return items.map((i) => readItemRules(i._source?.flags?.[MODULE_ID]?.item)).filter(Boolean);
  }

  return class BuxaItemDisplaySettings extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = { id: "bxf-item-display-settings", classes: ["bxf", "bxf-item-display-settings"], window: { title: "BUXA.IDS.Title" } };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/item-display-settings.hbs` } };
    // Changed somewhere else (another GM, a macro): show it.
    static BXF_SUBSCRIPTIONS = [{ event: "setting.changed", parts: ["body"], filter: (app, p) => p?.key === "itemDisplay" && app.#take() }];

    saved = deepClone(registry.get("itemDisplay"));
    draft = deepClone(this.saved);
    errors = {};
    #rest = async () => {};

    get bxfStateKey() { return "item-display-settings"; }
    /** Only a value that is not allowed waits; everything else is saved already. */
    get bxfDirty() { return !deepEqual(this.draft, this.saved); }
    get bxfProblems() { return Object.entries(this.errors).map(([path, msg]) => ({ sec: `ids-${path.split(".")[0]}`, path, text: `${this.#nameOf(path)}: ${msg}` })); }

    #view() { return prepareItemDisplayView({ draft: this.draft, counts: overrideCounts(allRules()), errors: this.errors, localize: L, format: F }); }
    #nameOf(path) {
      const { sections } = prepareItemDisplayView({ draft: this.draft, localize: L, format: F });
      return sections.flatMap((s) => [...s.rows.map((r) => [r.path, r.name]), ...(s.grids ?? []).flatMap((g) => g.cells.map((c) => [c.path, c.label]))]).find(([p]) => p === path)?.[1] ?? path;
    }

    #take() {
      const now = registry.get("itemDisplay");
      if (deepEqual(now, this.saved)) return false;
      this.saved = deepClone(now);
      this.draft = deepClone(now);
      this.errors = {};
      return true;
    }

    async _prepareContext(options) { return { ...(await super._prepareContext(options)), ...this.#view() }; }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      this.#rest = pointerRest(this.element, this.bxfScope);
      this.bxfScope.listen(this.element, "change", (event) => {
        const el = event.target.closest?.("[data-path]");
        if (el && this.element.contains(el)) this.#set(el.dataset.path, coerce(el.type === "checkbox" ? el.checked : el.value, el.dataset.type ?? "text"));
      });
      this.bxfScope.listen(this.element, "click", (event) => {
        const b = event.target.closest?.("[data-seg-path]");
        if (!b || !this.element.contains(b)) return;
        const path = b.dataset.segPath;
        if ("segReset" in b.dataset) return this.#set(path, getPath(defaultItemDisplay(), path));
        // Condition: "auto" / "hide", or "custom" which keeps (or starts) a text.
        const own = !["auto", "hide"].includes(this.draft.line.condition);
        this.#set(path, path === "line.condition" && b.dataset.segValue === "custom" ? (own ? this.draft.line.condition : "") : b.dataset.segValue);
      });
    }

    #set(path, value) {
      this.draft = setPath(this.draft, path, value);
      return this.bxfSave();
    }

    /** → false when a value is not allowed (it says so under its box). */
    async bxfSave() {
      const { value, errors } = normalizeItemDisplay(this.draft);
      this.errors = errorsByPath(errors);
      if (errors.length) { await this.#rest(); await this.render({ parts: ["body"] }); return false; }
      this.saved = deepClone(value);
      this.draft = deepClone(value);
      const res = await registry.set("itemDisplay", value);
      if (!res.ok) { notices.error(L("BUXA.PS.SaveFailed")); return false; }
      // Restyle what is open now: item sheets, item configurations, player sheets (tooltips, tiles).
      for (const app of env.foundry.applications.instances.values()) {
        if (app !== this && (app.document?.documentName === "Item" || app.document?.documentName === "Actor" || app.item)) app.render();
      }
      await this.#rest();
      await this.render({ parts: ["body"] });
      return true;
    }

    async bxfDiscard() { this.draft = deepClone(this.saved); this.errors = {}; await this.render({ parts: ["body"] }); }

    async bxfReset(sections) {
      const base = defaultItemDisplay();
      for (const part of sections.flatMap((s) => PARTS_OF[s] ?? [])) this.draft = setPath(this.draft, part, base[part]);
      return this.bxfSave();
    }
  };
}
