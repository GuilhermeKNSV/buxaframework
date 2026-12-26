import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { setActive, forget } from "../../core/dna/dna.mjs";
import { endSources } from "../../core/dna/grants.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { notices } from "../base/notices.mjs";
import { buildDnaSettingsView } from "./dna-settings-view.mjs";

/**
 * DNA settings for one character (ADR 0017 phase 3; owner brief §14), GM only, opened from the character sheet's title
 * bar. Every choice saves at once (the character's own DNA flag; documents only for Give and Remove).
 * deps: { env, registry, dnaTab }
 */
export function createDnaSettingsClass({ api }, BuxaAppMixin, { env, registry, dnaTab }) {
  const { HandlebarsApplicationMixin, ApplicationV2, DialogV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const rulesOf = (doc) => readItemRules(doc?._source?.flags?.[MODULE_ID]?.item);
  const open = new Map();

  class BuxaDnaSettings extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-dna-settings"],
      window: { icon: "fa-solid fa-dna", resizable: true },
      position: { width: 620, height: 640 }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/dna/settings.hbs`, scrollable: [".bxf-dnas"] } };

    constructor(actor) {
      super({ id: `bxf-dna-settings-${actor.id}` });
      this.actor = actor;
    }
    get title() { return F("BUXA.Dna.Set.Title", { name: this.actor.name }); }

    static open(actor) {
      if (!env.game.user.isGM) return null;
      const app = open.get(actor.uuid) ?? new BuxaDnaSettings(actor);
      open.set(actor.uuid, app);
      return app.render({ force: true });
    }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const owned = [...this.actor.items].map((i) => ({ id: i.id, name: i.name, img: i.img, rules: rulesOf(i), origin: i._source?.flags?.[MODULE_ID]?.origin ?? null }));
      const world = (env.game.items?.contents ?? []).filter((i) => rulesOf(i)?.kind === "dna").map((i) => ({ uuid: i.uuid, name: i.name, rarity: rulesOf(i)?.rarity })).sort((a, b) => a.name.localeCompare(b.name));
      return { ...context, s: buildDnaSettingsView({ cfg: registry.get("progression"), owned, flag: this.actor._source?.flags?.[MODULE_ID]?.dna, world, L, F }) };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      // Redraw with the character (any change to its DNA, from anywhere).
      this.actor.apps[this.id] = this;
      this.bxfScope.listen(this.element, "change", (e) => this.#onChange(e));
      this.bxfScope.listen(this.element, "click", (e) => this.#onClick(e));
    }

    _onClose(options) {
      delete this.actor.apps[this.id];
      open.delete(this.actor.uuid);
      return super._onClose?.(options);
    }

    async #save(produce, action) {
      const res = await dnaTab.write(this.actor, produce, action);
      if (!res.ok) notices.error(L("BUXA.Dna.Why.failed"));
      return res.ok;
    }

    async #onChange(e) {
      const t = e.target;
      const rulesFor = (id) => rulesOf(this.actor.items.get(id));
      if (t.dataset.dsActive !== undefined) {
        const field = t.dataset.dsActive;
        if (dnaTab.rejected(this.actor, field, t.value || null)) return this.render();
        return this.#save((d) => setActive(d, field, t.value || null, { rulesOf: rulesFor }).dna ?? d, "dna-gm-set");
      }
      if (t.dataset.dsRight !== undefined) {
        const field = t.dataset.dsRight;
        return this.#save((d) => { const rights = { ...d.rights }; if (t.value) rights[field] = t.value; else delete rights[field]; return { ...d, rights }; }, "dna-gm-right");
      }
      if (t.dataset.dsTab !== undefined) return this.#save((d) => ({ ...d, tab: t.value || null }), "dna-gm-tab");
      if (t.dataset.dsGive !== undefined && t.value) {
        const doc = await env.foundry.utils.fromUuid(t.value);
        if (doc) await dnaTab.give(this.actor, doc);
      }
      return undefined;
    }

    async #onClick(e) {
      const keep = e.target.closest?.("[data-ds-keep]");
      if (keep) {
        // Make it the character's for good: a GM source, the temporary ones end (nothing is removed).
        const id = keep.dataset.dsKeep;
        return this.#save((d) => ({ ...d, sources: { ...d.sources, [id]: [{ id: `gm${Date.now().toString(36)}`, kind: "gm" }] } }), "dna-gm-keep");
      }
      const end = e.target.closest?.("[data-ds-end]");
      if (end) {
        // Planned from the flag as stored at write time (a change made meanwhile is kept). The DNA flag first: if it
        // could not be written, no item is deleted (the flag would still list it).
        let plan = null;
        const have = [...this.actor.items].map((i) => i.id);
        if (!(await this.#save((d) => (plan = endSources(d, [end.dataset.dsEnd], have)).dna, "dna-gm-end"))) return undefined;
        if (plan?.removeIds.length) await this.actor.deleteEmbeddedDocuments("Item", plan.removeIds.filter((x) => this.actor.items.get(x)), { buxa: { via: "dna" } }).catch(() => notices.error(L("BUXA.Dna.Why.failed")));
        return undefined;
      }
      const rm = e.target.closest?.("[data-ds-remove]");
      if (rm) {
        const item = this.actor.items.get(rm.dataset.dsRemove);
        if (!item) return undefined;
        const ok = await DialogV2.confirm({ window: { title: L("BUXA.Dna.Remove") }, classes: ["bxf", "bxf-dialog"],
          content: `<p>${F("BUXA.Dna.RemoveAsk", { name: env.foundry.utils.escapeHTML(item.name), actor: env.foundry.utils.escapeHTML(this.actor.name) })}</p>`,
          yes: { label: L("BUXA.Dna.Remove"), icon: "" }, no: { label: L("BUXA.Common.Cancel"), icon: "" } });
        if (!ok) return undefined;
        if (!(await this.#save((d) => forget(d, item.id), "dna-gm-remove"))) return undefined;
        try { await this.actor.deleteEmbeddedDocuments("Item", [item.id], { buxa: { via: "dna" } }); } catch { notices.error(L("BUXA.Dna.Why.failed")); }
        return undefined;
      }
      const sheet = e.target.closest?.("[data-ds-open]");
      if (sheet) this.actor.items.get(sheet.dataset.dsOpen)?.sheet?.render(true);
      return undefined;
    }
  }
  return BuxaDnaSettings;
}
