import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { buildSettingsView, settingValue, resettable } from "./buxa-settings-context.mjs";
import { findPlace } from "./settings-pages.mjs";
import { embeddedEditor } from "./settings-embed.mjs";
import { searchSettings, hitsHtml } from "./settings-search.mjs";
import { wireSettingsNav, paintSections, folds } from "./settings-nav.mjs";
import { pointerRest } from "../base/pointer-rest.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { paintTokenGroups, listenTokenGroups } from "../tokens/group-looks.mjs";
import { settingsRun } from "./settings-runs.mjs";

/**
 * One Buxa settings window (M11a; reworked 2026-12-26, docs/settings-rework-plan.md): one list of pages, each a stack
 * of folding sections, a search that finds any setting and any editor field. Buxa's editors open inside their page.
 * A setting saves at once; what an editor holds back (it recalculates characters) waits in one bar at the bottom, and
 * closing the window asks about it. A setting that needs a reload asks Foundry's own reload prompt.
 * deps: { env, definitions, editors: { [id]: ApplicationV2 class } }
 */
export function createBuxaSettingsClass({ api }, BuxaAppMixin, { env, definitions, editors = {} }) {
  const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const get = (k) => env.game.settings.get(MODULE_ID, k);
  // The beams have a switch of their own and, from before it, an "off" look in the loot rules: one switch for both.
  const shown = (k) => (k === "lootBeams" ? get(k) === true && get("lootRules")?.look !== "off" : get(k));
  const embedded = new Map(Object.entries(editors).filter(([, Cls]) => Cls).map(([id, Cls]) => [id, embeddedEditor(Cls)]));
  const ask = (title, text, yes) => DialogV2.confirm({ classes: ["bxf", "bxf-dialog"], window: { title }, content: `<p>${text}</p>`, yes: { label: yes, icon: "" }, no: { label: L("BUXA.Common.Cancel"), icon: "" } });

  class BuxaSettings extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      id: "bxf-settings",
      classes: ["bxf", "bxf-settings"],
      window: { resizable: true, title: "BUXA.Set.Title", icon: "fa-solid fa-gear" },
      position: { width: 1120, height: 800 },
      actions: {
        bxfPage: BuxaSettings.#page, bxfHit: BuxaSettings.#hit, bxfClearSearch: BuxaSettings.#clear, bxfRun: BuxaSettings.#run, bxfDefault: BuxaSettings.#default,
        bxfResetPage: BuxaSettings.#resetPage, bxfSaveAll: function () { return this.#saveAll(); }, bxfDiscardAll: function () { return this.#discardAll(); }, bxfProblem: BuxaSettings.#problem
      }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/buxa-settings.hbs` } };

    page = null;
    query = "";
    hits = [];
    hitOn = null;
    index = [];
    /** Where to go once the page is drawn: { sec, key, text, path }. */
    goal = null;
    /** The editors shown so far, kept (with any unsaved draft) while the window is open. */
    apps = new Map();
    #nav = null;
    #rest = async () => {};

    async _prepareContext() {
      const v = buildSettingsView(definitions, shown, { isGM: env.game.user.isGM === true, localize: L, format: F, page: this.page, open: folds });
      Object.assign(this, { page: v.page, index: v.index });
      return { v, query: this.query, searching: Boolean(this.query), hits: this.#hitsHtml(), searchLabel: L("BUXA.Set.Search"), clearLabel: L("BUXA.Set.SearchClear") };
    }

    #hitsHtml() {
      this.hits = this.query ? searchSettings(this.index, this.query) : [];
      return this.query ? hitsHtml(this.hits, { on: this.hitOn, none: L("BUXA.Set.SearchNone"), count: F("BUXA.Set.SearchHits", { n: this.hits.length }) }) : "";
    }

    async _onRender(context, options) {
      await super._onRender(context, options);
      await this.#mountEditors(context.v.blocks.filter((b) => b.editor));
      paintTokenGroups(this.element, get("tokenGroups"), env);
      this.bxfRestoreScroll(); // the editors and the token groups were put in after the redraw
      this.#bar();
      const goal = this.goal;
      this.goal = null;
      if (goal) this.#nav?.go(goal); else this.#nav?.here();
    }

    /** The open page's editors go into their hosts, each showing its sections of this page; the others wait out of sight. */
    async #mountEditors(blocks) {
      for (const [id, app] of this.apps) if (!blocks.some((b) => b.editor === id)) app.element?.remove();
      if (env.game.user.isGM !== true) return;
      for (const b of blocks) {
        const host = this.element.querySelector(`[data-set-editor="${b.editor}"]`);
        const Cls = embedded.get(b.editor);
        if (!host || !Cls) continue;
        let app = this.apps.get(b.editor);
        if (!app) {
          app = new Cls({ id: `bxf-set-${b.editor}` });
          this.apps.set(b.editor, app);
        }
        app.bxfAfter = (a) => { if (a.element) paintSections(a.element, b.sections); this.#bar(); };
        if (!app.element) { app.bxfHost = host; await app.render({ force: true }); }
        else { app.mountIn(host); app.bxfAfter(app); }
      }
    }

    // ---------- what waits for Save

    #waiting() { return [...this.apps.values()].filter((a) => a.bxfDirty); }

    /** The bar at the bottom: there only while something waits, with the first problem to fix. */
    #bar() {
      const bar = this.element?.querySelector("[data-set-bar]");
      if (!bar) return;
      const apps = [...this.apps.values()];
      const problems = apps.flatMap((a) => a.bxfProblems ?? []);
      bar.classList.toggle("is-on", problems.length > 0 || apps.some((a) => a.bxfDirty));
      const btn = bar.querySelector("[data-action=bxfProblem]");
      btn.hidden = !problems.length;
      btn.textContent = problems.length ? problems[0].text + (problems.length > 1 ? ` (+${problems.length - 1})` : "") : "";
      bar.querySelector("[data-set-unsaved]").hidden = problems.length > 0;
    }

    /** → false when an editor could not save (its problem is in the bar) or the GM said no. */
    async #saveAll() {
      this.element.ownerDocument.activeElement?.blur?.(); // a field still being typed in counts
      for (const app of this.#waiting()) if ((await app.bxfSave()) === false) { this.#bar(); return false; }
      this.#bar();
      return true;
    }

    async #discardAll() {
      for (const app of this.apps.values()) if (app.bxfDirty || app.bxfProblems?.length) await app.bxfDiscard();
      this.#bar();
    }

    static #problem() {
      const p = [...this.apps.values()].flatMap((a) => a.bxfProblems ?? [])[0];
      if (!p) return;
      this.goal = { sec: p.sec, path: p.path };
      this.page = findPlace(p.sec)?.page ?? this.page;
      this.render();
    }

    /** Closing asks about what waits (it used to be dropped without a word). */
    async close(options = {}) {
      if (this.#waiting().length && !options.bxfReally) {
        const answer = await DialogV2.wait({
          classes: ["bxf", "bxf-dialog"], window: { title: L("BUXA.PS.Unsaved") }, content: `<p>${L("BUXA.Set.CloseAsk")}</p>`, rejectClose: false,
          buttons: [{ action: "save", label: L("BUXA.PS.Save"), icon: "", default: true }, { action: "discard", label: L("BUXA.Set.Discard"), icon: "" }, { action: "cancel", label: L("BUXA.Common.Cancel"), icon: "" }]
        });
        if (answer !== "save" && answer !== "discard") return this;
        if (answer === "save" && !(await this.#saveAll())) return this;
      }
      return super.close(options);
    }

    async _onClose(options) {
      await super._onClose?.(options);
      for (const app of this.apps.values()) await app.close({ bxfReally: true });
      this.apps.clear();
    }

    // ---------- listeners

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      this.#nav = wireSettingsNav(this.element, { scope: this.bxfScope });
      this.#rest = pointerRest(this.element, this.bxfScope);
      const own = (el) => el && !el.closest(".bxf-embedded");
      listenTokenGroups(this.element, this.bxfScope, {
        env, redraw: () => this.render(), cfg: () => get("tokenGroups"), pick: (current) => pickImage({ current, last: true }),
        write: (edit) => this.#write("tokenGroups", "tokenGroups", { current: get("tokenGroups"), ...edit })
      });
      this.bxfScope.listen(this.element, "change", (e) => {
        const el = e.target.closest?.("[data-set-key]");
        if (!own(el)) return;
        const { setKey: key, setKind: kind } = el.dataset;
        // A vision cell sends which kind and field changed, a token group cell the edit (core/tokens/stamp
        // editTokenGroups), both with the setting as it is now.
        if (kind === "tokenGroups") return this.#write(key, kind, { current: get(key), op: el.dataset.op, id: el.dataset.id, field: el.dataset.field, kind: el.dataset.kind, value: el.value });
        this.#write(key, kind, kind === "vision" ? { current: get(key), kind: el.dataset.vk, field: el.dataset.vf, value: el.value } : el.type === "checkbox" ? el.checked : el.value);
      });
      this.bxfScope.listen(this.element, "input", (e) => {
        // Search: the list on the left shows what matches, as you type (no redraw: the box keeps its focus).
        if (e.target.matches?.("[data-set-search]")) return this.#search(e.target.value);
        // A slider shows its value while it moves; it saves when let go ("change").
        const out = e.target.matches?.("input[type=range]") && own(e.target) ? e.target.nextElementSibling : null;
        if (out) out.textContent = `${e.target.value}%`;
      });
      this.bxfScope.listen(this.element, "keydown", (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
          e.preventDefault(); e.stopPropagation();
          this.element.querySelector("[data-set-search]")?.select();
          return;
        }
        if (!e.target.matches?.("[data-set-search]")) return;
        if (e.key === "Escape" && this.query) { e.preventDefault(); e.stopPropagation(); BuxaSettings.#clear.call(this); }
        if (e.key === "Enter") { e.preventDefault(); this.element.querySelector("[data-set-hits] [data-action=bxfHit]")?.click(); }
      });
      this.bxfScope.listen(this.element, "click", (e) => {
        const el = e.target.closest?.("button[data-set-kind=choice]");
        if (own(el)) this.#write(el.dataset.setKey, "choice", el.dataset.value);
        const tg = e.target.closest?.("button[data-set-kind=tokenGroups]");
        if (own(tg)) this.#write(tg.dataset.setKey, "tokenGroups", { current: get(tg.dataset.setKey), op: tg.dataset.op, id: tg.dataset.id, field: tg.dataset.field, value: tg.dataset.value });
      });
    }

    #search(text) {
      this.query = text.trim();
      this.hitOn = null;
      const side = this.element.querySelector("[data-set-side]");
      side?.classList.toggle("is-search", Boolean(this.query));
      const list = side?.querySelector("[data-set-hits]");
      if (list) list.innerHTML = this.#hitsHtml();
    }

    async #write(key, kind, raw) {
      const def = definitions[key];
      if (!def || (def.scope === "world" && !env.game.user.isGM)) return;
      const res = settingValue(def, kind, raw);
      if (!res.ok) { notices.warn(L("BUXA.Set.Invalid")); await this.#rest(); return this.render(); }
      if (key === "lootBeams" && res.value && get("lootRules")?.look === "off") await env.game.settings.set(MODULE_ID, "lootRules", { ...get("lootRules"), look: "pillar" });
      await env.game.settings.set(MODULE_ID, key, res.value);
      if (def.requiresReload) await env.foundry.applications.settings.SettingsConfig.reloadConfirm({ world: def.scope === "world" });
      await this.#rest();
      return this.render();
    }

    /** Back to Buxa's own value: one setting. */
    static #default(_e, el) {
      const def = definitions[el.dataset.key];
      if (def) this.#write(el.dataset.key, el.dataset.kind === "invert" ? "toggle" : el.dataset.kind, def.default);
    }

    /** Everything on this page back to Buxa's own values (an editor's draft still waits for Save). */
    static async #resetPage() {
      const { rows, editors: eds } = resettable(definitions, this.page, { isGM: env.game.user.isGM === true });
      const name = L(`BUXA.Set.Page.${this.page}`);
      if (!(await ask(L("BUXA.Set.ResetPage"), F("BUXA.Set.ResetPageAsk", { name }), L("BUXA.Set.ResetPage")))) return;
      let reload = null;
      for (const r of rows) {
        const def = definitions[r.key];
        if (get(r.key) === def.default) continue;
        await env.game.settings.set(MODULE_ID, r.key, def.default);
        if (def.requiresReload) reload = def;
      }
      for (const e of eds) await this.apps.get(e.id)?.bxfReset?.(e.sections);
      if (reload) await env.foundry.applications.settings.SettingsConfig.reloadConfirm({ world: reload.scope === "world" });
      this.render();
    }

    static #page(_e, el) { Object.assign(this, { page: el.dataset.page, goal: null }); this.render(); }
    static #hit(_e, el) {
      this.hitOn = Number(el.dataset.hit);
      const h = this.hits[this.hitOn];
      if (!h) return;
      Object.assign(this, { page: h.page, goal: { sec: h.sec, key: h.key, text: h.text } });
      this.render();
    }

    /** A page button that runs a job (owner 2026-12-13), after the GM says yes; "open" ones only bring a window forward. */
    static async #run(_e, el) {
      const key = el.dataset.run;
      const fn = settingsRun(key);
      if (!fn) return;
      if (el.dataset.open) return fn();
      if (env.game.user.isGM !== true) return;
      if (!(await ask(L(`BUXA.Set.Action.${key}.Name`), L(`BUXA.Set.Action.${key}.Confirm`), L(`BUXA.Set.Action.${key}.Button`)))) return;
      el.disabled = true;
      el.textContent = L("BUXA.Set.Action.Run");
      try { const r = await fn(); if (r?.text) notices.info(r.text); }
      finally { if (this.rendered) this.render(); }
    }
    static #clear() { Object.assign(this, { query: "", hitOn: null }); this.render(); }

    /** One window, brought forward; `name` opens a page or one of its sections (names from before the rework too). */
    static open(name = null) {
      const app = env.foundry.applications.instances.get("bxf-settings") ?? new BuxaSettings();
      const at = name ? findPlace(name) : null;
      if (at) Object.assign(app, { page: at.page, goal: at.sec ? { sec: at.sec } : null });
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
