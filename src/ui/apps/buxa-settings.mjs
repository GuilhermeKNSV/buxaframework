import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { buildSettingsView, settingValue } from "./buxa-settings-context.mjs";

/**
 * One Buxa settings window (M11a; design m5/SettingsWindow; vision pillar 2): every Buxa setting grouped in one
 * place. Foundry's own settings list keeps a single "Open Buxa settings" button. Changes save at once; a setting that
 * needs a reload asks Foundry's own reload prompt.
 * deps: { env, definitions, editors: { [id]: () => void } }
 */
export function createBuxaSettingsClass({ api }, BuxaAppMixin, { env, definitions, editors }) {
  const { ApplicationV2, HandlebarsApplicationMixin } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);

  class BuxaSettings extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      id: "bxf-settings",
      classes: ["bxf", "bxf-settings"],
      window: { resizable: true, title: "BUXA.Set.Title", icon: "fa-solid fa-gear" },
      position: { width: 860, height: 600 },
      actions: { bxfGroup: BuxaSettings.#group, bxfEditor: BuxaSettings.#editor }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/buxa-settings.hbs` } };

    group = null;

    async _prepareContext() {
      const v = buildSettingsView(definitions, (k) => env.game.settings.get(MODULE_ID, k), { isGM: env.game.user.isGM === true, localize: L, format: F, group: this.group });
      this.group = v.group;
      return { v };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      this.bxfScope.listen(this.element, "change", (e) => {
        const el = e.target.closest?.("[data-set-key]");
        if (!el) return;
        // A vision cell sends which kind and field changed, with the setting as it is now.
        const raw = el.dataset.setKind === "cmbRules" ? { current: env.game.settings.get(MODULE_ID, el.dataset.setKey), field: el.dataset.field, value: el.type === "checkbox" ? el.checked : el.value } : el.dataset.setKind === "vision" ? { current: env.game.settings.get(MODULE_ID, el.dataset.setKey), kind: el.dataset.vk, field: el.dataset.vf, value: el.value } : el.type === "checkbox" ? el.checked : el.value;
        this.#write(el.dataset.setKey, el.dataset.setKind, raw);
      });
      // A slider shows its value while it moves; it saves when let go ("change").
      this.bxfScope.listen(this.element, "input", (e) => {
        const out = e.target.matches?.("input[type=range]") ? e.target.nextElementSibling : null;
        if (out) out.textContent = `${e.target.value}%`;
      });
      this.bxfScope.listen(this.element, "click", (e) => {
        const el = e.target.closest?.("button[data-set-kind=choice]");
        if (el) this.#write(el.dataset.setKey, "choice", el.dataset.value);
        const cm = e.target.closest?.("button[data-set-kind=cmbRules]");
        if (cm) this.#write(cm.dataset.setKey, "cmbRules", { current: env.game.settings.get(MODULE_ID, cm.dataset.setKey), field: "mode", value: cm.dataset.value });
      });
    }

    async #write(key, kind, raw) {
      const def = definitions[key];
      if (!def || (def.scope === "world" && !env.game.user.isGM)) return;
      const res = settingValue(def, kind, raw);
      if (!res.ok) { notices.warn(L("BUXA.Set.Invalid")); return this.render(); }
      await env.game.settings.set(MODULE_ID, key, res.value);
      if (def.requiresReload) await env.foundry.applications.settings.SettingsConfig.reloadConfirm({ world: def.scope === "world" });
      return this.render();
    }

    static #group(_e, el) { this.group = el.dataset.group; this.render(); }
    static #editor(_e, el) { if (env.game.user.isGM) editors[el.dataset.editor]?.(); }

    /** Foundry opens a settings menu with `new type()` then `render(true)`: one window, brought forward. */
    static open() {
      const app = env.foundry.applications.instances.get("bxf-settings") ?? new BuxaSettings();
      return app.render({ force: true });
    }
  }

  /**
   * The Settings → Buxa button. Foundry opens a menu with `new type()` then `render(true)`; this stand-in never draws
   * itself and opens the one Buxa settings window, so a second click brings it forward instead of orphaning it.
   */
  class BuxaSettingsMenu extends ApplicationV2 {
    async render() { BuxaSettings.open(); return this; }
  }
  BuxaSettings.Menu = BuxaSettingsMenu;
  return BuxaSettings;
}
