import { holdersOf } from "../../core/progression/holders.mjs";
import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { deepClone, deepEqual } from "../../core/deep.mjs";
import { setPath, coerce, errorsByPath } from "../../core/forms.mjs";
import { defaultProgressionConfig, normalizeProgressionConfig } from "../../core/progression/config.mjs";
import { addEntry, removeEntry, moveEntry, configImpact } from "../../core/progression/config-edit.mjs";
import { normalizeInventoryConfig } from "../../core/inventory/board.mjs";
import { normalizeLootRules } from "../../core/loot/records.mjs";
import { prepareSettingsView } from "./progression-settings-context.mjs";
import { enhanceFormulaBoxes } from "../base/formula-box.mjs";
import { setupFormulaContext } from "../base/formula-context.mjs";
import { formulaNames, resolverFor } from "../../core/progression/calculated.mjs";
import { evaluateCalculated } from "../../core/formula/formula.mjs";

/**
 * GM Player Sheet settings (spec progression R44-R64; design m3/Settings.dc.html).
 * Edits an in-memory draft (typing never re-renders); Save validates, shows who is affected,
 * writes the world setting, then recalculates every affected actor and syncs dnd5e labels.
 * deps: { registry, progression, env }
 */
export function createProgressionSettingsClass({ api }, BuxaAppMixin, { registry, progression, env }) {
  const { HandlebarsApplicationMixin, ApplicationV2, DialogV2 } = api;
  // ADR 0018: every window's formula box reads the world's names and an example character from here.
  setupFormulaContext({ registry, progression, env });
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);

  return class BuxaProgressionSettings extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      id: "bxf-progression-settings",
      classes: ["bxf", "bxf-progression-settings"],
      window: { title: "BUXA.PS.Title", resizable: true },
      position: { width: 1000, height: 760 },
      actions: {
        add: BuxaProgressionSettings.#add, remove: BuxaProgressionSettings.#remove, move: BuxaProgressionSettings.#move,
        open: BuxaProgressionSettings.#open, save: BuxaProgressionSettings.#save, discard: BuxaProgressionSettings.#discard,
        reset: BuxaProgressionSettings.#reset, who: BuxaProgressionSettings.#who, whoRemove: BuxaProgressionSettings.#whoRemove
      }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/progression-settings.hbs` } };

    static open() {
      if (!env.game.user.isGM) return null;
      const existing = env.foundry.applications.instances.get("bxf-progression-settings");
      return (existing ?? new BuxaProgressionSettings()).render({ force: true });
    }

    draft = deepClone(registry.get("progression"));
    saved = deepClone(this.draft);
    inv = deepClone(registry.get("inventory"));
    invSaved = deepClone(this.inv);
    loot = deepClone(registry.get("lootRules"));
    lootSaved = deepClone(this.loot);
    errors = {};
    openEntry = {};

    get bxfStateKey() { return "progression-settings"; }
    get #dirty() { return !deepEqual(this.draft, this.saved) || !deepEqual(this.inv, this.invSaved) || !deepEqual(this.loot, this.lootSaved); }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const actors = (env.game.actors?.contents ?? []).filter((a) => a.type === "character" || a.type === "npc").map((a) => ({ id: a.id, name: a.name, type: a.type })).sort((a, b) => a.name.localeCompare(b.name));
      return { ...context, ...prepareSettingsView({ draft: this.draft, inv: this.inv, loot: this.loot, errors: this.errors, dirty: this.#dirty, open: this.openEntry, localize: L, actors }) };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const onEdit = (event) => {
        // "Who has it" → add a character or NPC (a select that adds and resets).
        const add = event.target.closest?.("[data-who-add]");
        if (add && event.type === "change" && add.value) {
          this.#setHolders(Number(add.dataset.whoAdd), (h) => ({ ...h, actors: [...new Set([...h.actors, add.value])] }));
          return;
        }
        const el = event.target.closest?.("[data-path]");
        if (!el || !this.element.contains(el)) return;
        const isChoice = el.tagName === "SELECT" || el.type === "checkbox" || el.type === "color";
        if (event.type === "input" && isChoice) return;
        const raw = el.type === "checkbox" ? el.checked : el.value;
        const value = coerce(raw, el.dataset.type ?? "text");
        const path = el.dataset.path;
        // Inventory and loot rules are their own world settings ("inv." / "loot." paths).
        if (path.startsWith("inv.")) this.inv = setPath(this.inv, path.slice(4), value);
        else if (path.startsWith("loot.")) this.loot = setPath(this.loot, path.slice(5), value);
        else this.draft = setPath(this.draft, path, value);
        // Choices and renames change other parts of the window (pickers, headers): re-render (R62).
        if (isChoice || event.type === "change") this.render({ parts: ["body"] });
      };
      this.bxfScope.listen(this.element, "input", onEdit);
      this.bxfScope.listen(this.element, "change", onEdit);
    }

    async _onRender(context, options) {
      await super._onRender(context, options);
      // ADR 0018: formula boxes, with the live answer for the first player character (the draft's formulas).
      enhanceFormulaBoxes(this.element, { names: formulaNames(this.draft), sample: this.#sample() });
    }

    #sample() {
      const actor = (env.game.actors?.contents ?? []).find((a) => a.type === "character" && a.hasPlayerOwner) ?? (env.game.actors?.contents ?? []).find((a) => a.type === "character");
      if (!actor) return null;
      try {
        const st = progression.state(actor);
        const { values } = evaluateCalculated(this.draft.calculated ?? [], resolverFor(st));
        return { name: actor.name, resolve: resolverFor(st, values) };
      } catch { return null; }
    }

    static #add(_e, el) {
      this.draft = addEntry(this.draft, el.dataset.list);
      // A new resource opens at once: its "Who has it" (no one yet) is the first thing to set.
      if (el.dataset.list === "resources") this.openEntry = { ...this.openEntry, resources: this.draft.resources.at(-1)?.id ?? null };
      this.render({ parts: ["body"] });
    }

    #setHolders(i, fn) {
      const r = this.draft.resources[i];
      if (!r) return;
      this.draft = setPath(this.draft, `resources.${i}.holders`, fn(holdersOf(r)));
      this.render({ parts: ["body"] });
    }
    static #who(_e, el) { this.#setHolders(Number(el.dataset.i), (h) => ({ ...h, mode: el.dataset.mode })); }
    static #whoRemove(_e, el) { this.#setHolders(Number(el.dataset.i), (h) => ({ ...h, actors: h.actors.filter((a) => a !== el.dataset.actor) })); }

    static #remove(_e, el) {
      this.draft = removeEntry(this.draft, el.dataset.list, el.dataset.id);
      this.render({ parts: ["body"] });
    }

    static #move(_e, el) {
      this.draft = moveEntry(this.draft, el.dataset.list, el.dataset.id, Number(el.dataset.delta));
      this.render({ parts: ["body"] });
    }

    static #open(_e, el) {
      const { list, id } = el.dataset;
      this.openEntry = { ...this.openEntry, [list]: this.openEntry[list] === id ? null : id };
      this.render({ parts: ["body"] });
    }

    static #discard() {
      this.draft = deepClone(this.saved);
      this.inv = deepClone(this.invSaved);
      this.loot = deepClone(this.lootSaved);
      this.errors = {};
      this.close();
    }

    /** Reset this window only (R63); the module-wide reset lives in module config. */
    static async #reset() {
      const ok = await DialogV2.confirm({
        window: { title: L("BUXA.PS.ResetTitle") }, content: `<p>${L("BUXA.PS.ResetText")}</p>`,
        yes: { label: L("BUXA.PS.Reset"), icon: "" }, no: { label: L("BUXA.Common.Cancel"), icon: "" }
      });
      if (!ok) return;
      this.draft = defaultProgressionConfig();
      this.errors = {};
      this.render({ parts: ["body"] });
    }

    static async #save() {
      const { value, errors } = normalizeProgressionConfig(this.draft);
      this.errors = errorsByPath(errors);
      if (errors.length) return this.render({ parts: ["body"] });
      const actors = (env.game.actors?.contents ?? []).filter((a) => a.type === "character" || value.general.actorTypes.includes(a.type));
      const affected = configImpact(value, actors.map((a) => progression.impactInput(a)));
      if (affected.length) {
        const rows = affected.map((a) => `<li><b>${foundryEscape(a.name)}</b>: ${F("BUXA.PS.ImpactRow", { refunded: a.refunded, revoked: a.revoked })}</li>`).join("");
        const ok = await DialogV2.confirm({
          window: { title: L("BUXA.PS.ImpactTitle") }, classes: ["bxf", "bxf-dialog"],
          content: `<div class="bxf-dlg"><p>${F("BUXA.PS.ImpactText", { n: affected.length })}</p><ul>${rows}</ul></div>`,
          yes: { label: L("BUXA.PS.Save"), icon: "" }, no: { label: L("BUXA.Common.Cancel"), icon: "" }
        });
        if (!ok) return undefined;
      }
      const invN = normalizeInventoryConfig(this.inv);
      const lootN = normalizeLootRules(this.loot);
      const more = { ...errorsByPath(invN.errors.map((e) => `inv.${e}`)), ...errorsByPath(lootN.errors.map((e) => `loot.${e}`)) };
      if (Object.keys(more).length) { this.errors = { ...this.errors, ...more }; return this.render({ parts: ["body"] }); }
      await registry.set("inventory", invN.value);
      await registry.set("lootRules", lootN.value);
      this.invSaved = deepClone(invN.value);
      this.lootSaved = deepClone(lootN.value);
      const res = await registry.set("progression", value);
      if (!res.ok) return notices.error(L("BUXA.PS.SaveFailed"));
      this.saved = deepClone(value);
      this.draft = deepClone(value);
      for (const actor of actors) {
        await progression.recalc(actor);
        await progression.syncLabels(actor);
      }
      notices.info(L("BUXA.PS.Saved"));
      for (const app of env.foundry.applications.instances.values()) if (app.document?.documentName === "Actor") app.render();
      return this.render({ parts: ["body"] });
    }
  };
}

const foundryEscape = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
