import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { buildSettingsView, settingValue } from "./buxa-settings-context.mjs";
import { embeddedEditor } from "./settings-embed.mjs";
import { searchSettings, hitsHtml } from "./settings-search.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { paintTokenGroups, listenTokenGroups } from "../tokens/group-looks.mjs";
import { settingsRun } from "./settings-runs.mjs";

/**
 * One Buxa settings window (M11a; reworked 2026-12-12, board option A): tabs on top, pages down the left, a search
 * that finds any setting. Buxa's editors (player sheet, item display, icons, categories, economy, equipment layout,
 * effects list) open inside their page instead of in windows of their own. Foundry's own settings list keeps a single
 * "Open Buxa settings" button. Changes save at once; a setting that needs a reload asks Foundry's own reload prompt.
 * deps: { env, definitions, editors: { [id]: ApplicationV2 class } }
 */
export function createBuxaSettingsClass({ api }, BuxaAppMixin, { env, definitions, editors = {} }) {
  const { ApplicationV2, HandlebarsApplicationMixin } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const embedded = new Map(Object.entries(editors).filter(([, Cls]) => Cls).map(([id, Cls]) => [id, embeddedEditor(Cls)]));

  class BuxaSettings extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      id: "bxf-settings",
      classes: ["bxf", "bxf-settings"],
      window: { resizable: true, title: "BUXA.Set.Title", icon: "fa-solid fa-gear" },
      position: { width: 1180, height: 800 },
      actions: { bxfTab: BuxaSettings.#tab, bxfPage: BuxaSettings.#page, bxfHit: BuxaSettings.#hit, bxfClearSearch: BuxaSettings.#clear, bxfRun: BuxaSettings.#run }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/buxa-settings.hbs` } };

    tab = null;
    page = null;
    query = "";
    hit = null;
    index = [];
    /** The editors shown so far, kept (with any unsaved draft) while the window is open. */
    apps = new Map();

    async _prepareContext() {
      const v = buildSettingsView(definitions, (k) => env.game.settings.get(MODULE_ID, k), { isGM: env.game.user.isGM === true, localize: L, format: F, tab: this.tab, page: this.page });
      Object.assign(this, { tab: v.tab, page: v.page, index: v.index });
      return { v, query: this.query, searching: Boolean(this.query), hits: this.#hitsHtml(), searchLabel: L("BUXA.Set.Search"), clearLabel: L("BUXA.Set.SearchClear") };
    }

    #hitsHtml() {
      if (!this.query) return "";
      const hits = searchSettings(this.index, this.query);
      return hitsHtml(hits, { page: this.page, key: this.hit, none: L("BUXA.Set.SearchNone"), count: F("BUXA.Set.SearchHits", { n: hits.length }) });
    }

    async _onRender(context, options) {
      await super._onRender(context, options);
      await this.#mountEditor(context.v.editor);
      paintTokenGroups(this.element, env.game.settings.get(MODULE_ID, "tokenGroups"), env);
      this.bxfRestoreScroll(); // the page editor and the token groups were put in after the redraw
      if (this.hit) {
        const row = this.element.querySelector(`[data-set-row="${CSS.escape(this.hit)}"]`);
        row?.classList.add("is-hit");
        row?.scrollIntoView({ block: "center" });
      }
    }

    /** The open page's editor goes into its host; every other editor waits out of sight. */
    async #mountEditor(ed) {
      for (const [id, app] of this.apps) if (id !== ed?.id) app.element?.remove();
      const host = this.element.querySelector("[data-set-editor]");
      if (!ed || !host || env.game.user.isGM !== true) return;
      let app = this.apps.get(ed.id);
      if (!app) {
        const Cls = embedded.get(ed.id);
        if (!Cls) return;
        app = new Cls({ id: `bxf-set-${ed.id}` });
        app.bxfHost = host;
        this.apps.set(ed.id, app);
        await app.render({ force: true });
      } else app.mountIn(host);
      // An editor with sections of its own: this page is one of them (its own list of sections is hidden).
      if (ed.section) app.element?.querySelector(`nav[data-bxf-tab-group="${ed.tabGroup}"] [data-bxf-tab="${ed.section}"]`)?.click();
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const own = (el) => el && !el.closest(".bxf-embedded");
      listenTokenGroups(this.element, this.bxfScope, {
        env, redraw: () => this.render(), cfg: () => env.game.settings.get(MODULE_ID, "tokenGroups"), pick: (current) => pickImage({ current, last: true }),
        write: (edit) => this.#write("tokenGroups", "tokenGroups", { current: env.game.settings.get(MODULE_ID, "tokenGroups"), ...edit })
      });
      this.bxfScope.listen(this.element, "change", (e) => {
        const el = e.target.closest?.("[data-set-key]");
        if (!own(el)) return;
        // A vision cell sends which kind and field changed, with the setting as it is now.
        // A token group cell sends the edit (core/tokens/stamp editTokenGroups) with the setting as it is now.
        if (el.dataset.setKind === "tokenGroups") return this.#write(el.dataset.setKey, "tokenGroups", { current: env.game.settings.get(MODULE_ID, el.dataset.setKey), op: el.dataset.op, id: el.dataset.id, field: el.dataset.field, kind: el.dataset.kind, value: el.value });
        const raw = el.dataset.setKind === "cmbRules" ? { current: env.game.settings.get(MODULE_ID, el.dataset.setKey), field: el.dataset.field, value: el.type === "checkbox" ? el.checked : el.value } : el.dataset.setKind === "vision" ? { current: env.game.settings.get(MODULE_ID, el.dataset.setKey), kind: el.dataset.vk, field: el.dataset.vf, value: el.value } : el.type === "checkbox" ? el.checked : el.value;
        this.#write(el.dataset.setKey, el.dataset.setKind, raw);
      });
      this.bxfScope.listen(this.element, "input", (e) => {
        // Search: the list on the left shows what matches, as you type (no redraw: the box keeps its focus).
        if (e.target.matches?.("[data-set-search]")) return this.#search(e.target.value);
        // A slider shows its value while it moves; it saves when let go ("change").
        const out = e.target.matches?.("input[type=range]") && own(e.target) ? e.target.nextElementSibling : null;
        if (out) out.textContent = `${e.target.value}%`;
      });
      this.bxfScope.listen(this.element, "keydown", (e) => {
        if (!e.target.matches?.("[data-set-search]")) return;
        if (e.key === "Escape" && this.query) { e.preventDefault(); e.stopPropagation(); BuxaSettings.#clear.call(this); }
        if (e.key === "Enter") { e.preventDefault(); this.element.querySelector("[data-set-hits] [data-action=bxfHit]")?.click(); }
      });
      this.bxfScope.listen(this.element, "click", (e) => {
        const el = e.target.closest?.("button[data-set-kind=choice]");
        if (own(el)) this.#write(el.dataset.setKey, "choice", el.dataset.value);
        const tg = e.target.closest?.("button[data-set-kind=tokenGroups]");
        if (own(tg)) this.#write(tg.dataset.setKey, "tokenGroups", { current: env.game.settings.get(MODULE_ID, tg.dataset.setKey), op: tg.dataset.op, id: tg.dataset.id, field: tg.dataset.field, value: tg.dataset.value });
        const cm = e.target.closest?.("button[data-set-kind=cmbRules]");
        if (own(cm)) this.#write(cm.dataset.setKey, "cmbRules", { current: env.game.settings.get(MODULE_ID, cm.dataset.setKey), field: "mode", value: cm.dataset.value });
      });
    }

    #search(text) {
      this.query = text.trim();
      const side = this.element.querySelector("[data-set-side]");
      side?.classList.toggle("is-search", Boolean(this.query));
      const list = side?.querySelector("[data-set-hits]");
      if (list) list.innerHTML = this.#hitsHtml();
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

    async _onClose(options) {
      await super._onClose?.(options);
      for (const app of this.apps.values()) await app.close({ bxfReally: true });
      this.apps.clear();
    }

    static #tab(_e, el) { Object.assign(this, { tab: el.dataset.tab, page: null, hit: null }); this.render(); }
    static #page(_e, el) { Object.assign(this, { page: el.dataset.page, hit: null }); this.render(); }
    static #hit(_e, el) { Object.assign(this, { page: el.dataset.page, hit: el.dataset.key || null }); this.render(); }
    /** A page button that runs a job (owner 2026-12-13), after the GM says yes. */
    static async #run(_e, el) {
      const key = el.dataset.run;
      const fn = settingsRun(key);
      if (!fn || env.game.user.isGM !== true) return;
      const yes = await api.DialogV2.confirm({ classes: ["bxf", "bxf-dialog"], window: { title: L(`BUXA.Set.Action.${key}.Name`) }, content: `<p>${L(`BUXA.Set.Action.${key}.Confirm`)}</p>` });
      if (!yes) return;
      el.disabled = true;
      el.textContent = L("BUXA.Set.Action.Run");
      try { const r = await fn(); if (r?.text) notices.info(r.text); }
      finally { if (this.rendered) this.render(); }
    }
    static #clear() { Object.assign(this, { query: "", hit: null }); this.render(); }

    /** One window, brought forward; `page` opens a page (or a tab's first page). */
    static open(page = null) {
      const app = env.foundry.applications.instances.get("bxf-settings") ?? new BuxaSettings();
      if (page) Object.assign(app, { page, hit: null });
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
