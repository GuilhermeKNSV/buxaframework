import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { deepClone, deepEqual } from "../../core/deep.mjs";
import { setPath, coerce } from "../../core/forms.mjs";
import { normalizeItemDisplay, overrideCounts } from "../../core/items/display-defaults.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { prepareItemDisplayView } from "./item-display-settings-context.mjs";

/**
 * GM "Item display defaults" (ADR 0015; items R87-R88, R95; design m2d/WorldDefaults).
 * Edits a draft of the world setting; Save validates, writes it, and redraws open item sheets and configs.
 * Items that set their own value are counted per option ("2 items differ").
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
    static DEFAULT_OPTIONS = {
      id: "bxf-item-display-settings",
      classes: ["bxf", "bxf-progression-settings", "bxf-item-display-settings"],
      window: { title: "BUXA.IDS.Title", resizable: true },
      position: { width: 900, height: 700 },
      actions: { save: BuxaItemDisplaySettings.#save, discard: BuxaItemDisplaySettings.#discard }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/item-display-settings.hbs` } };

    draft = deepClone(registry.get("itemDisplay"));
    saved = deepClone(this.draft);
    errors = [];

    get bxfStateKey() { return "item-display-settings"; }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      return { ...context, ...prepareItemDisplayView({ draft: this.draft, counts: overrideCounts(allRules()), errors: this.errors, dirty: !deepEqual(this.draft, this.saved), localize: L, format: F }) };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const onEdit = (event) => {
        const el = event.target.closest?.("[data-path]");
        if (!el || !this.element.contains(el)) return;
        const isChoice = el.tagName === "SELECT" || el.type === "checkbox";
        if (event.type === "input" && isChoice) return;
        const raw = el.type === "checkbox" ? el.checked : el.value;
        this.draft = setPath(this.draft, el.dataset.path, coerce(raw, el.dataset.type ?? "text"));
        if (isChoice || event.type === "change") this.render({ parts: ["body"] });
      };
      this.bxfScope.listen(this.element, "input", onEdit);
      this.bxfScope.listen(this.element, "change", onEdit);
      this.bxfScope.listen(this.element, "click", (event) => {
        const b = event.target.closest?.("[data-ids-path]");
        if (!b || !this.element.contains(b)) return;
        const { idsPath: path, idsValue: value } = b.dataset;
        // Condition: "auto" / "hide", or "custom" which keeps (or starts) a text.
        if (path === "line.conditionMode") {
          const cur = this.draft.line.condition;
          this.draft = setPath(this.draft, "line.condition", value === "custom" ? (["auto", "hide"].includes(cur) ? "" : cur) : value);
        } else this.draft = setPath(this.draft, path, value);
        this.render({ parts: ["body"] });
      });
    }

    static #discard() {
      this.draft = deepClone(this.saved);
      this.errors = [];
      this.close();
    }

    static async #save() {
      const { value, errors } = normalizeItemDisplay(this.draft);
      this.errors = errors;
      if (errors.length) return this.render({ parts: ["body"] });
      const res = await registry.set("itemDisplay", value);
      if (!res.ok) return notices.error(L("BUXA.PS.SaveFailed"));
      this.saved = deepClone(value);
      this.draft = deepClone(value);
      notices.info(L("BUXA.IDS.Saved"));
      // Restyle what is open now: item sheets, item configurations, player sheets (tooltips, tiles).
      for (const app of env.foundry.applications.instances.values()) {
        if (app !== this && (app.document?.documentName === "Item" || app.document?.documentName === "Actor" || app.item)) app.render();
      }
      return this.render({ parts: ["body"] });
    }
  };
}
