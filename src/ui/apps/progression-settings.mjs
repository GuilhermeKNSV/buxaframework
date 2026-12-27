import { holdersOf } from "../../core/progression/holders.mjs";
import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { deepClone, deepEqual } from "../../core/deep.mjs";
import { merge3 } from "../../core/merge3.mjs";
import { setPath, coerce, errorsByPath } from "../../core/forms.mjs";
import { defaultProgressionConfig, normalizeProgressionConfig } from "../../core/progression/config.mjs";
import { LISTS, addEntry, removeEntry, moveEntry, reorderEntries, configImpact } from "../../core/progression/config-edit.mjs";
import { defaultInventoryConfig, normalizeInventoryConfig } from "../../core/inventory/board.mjs";
import { defaultLootRules, normalizeLootRules } from "../../core/loot/records.mjs";
import { prepareSettingsView, errorInWords, sectionOf } from "./progression-settings-context.mjs";
import { enhanceFormulaBoxes } from "../base/formula-box.mjs";
import { setupFormulaContext } from "../base/formula-context.mjs";
import { pointerRest } from "../base/pointer-rest.mjs";
import { makeSortable } from "../base/sortable.mjs";
import { formulaNames, resolverFor } from "../../core/progression/calculated.mjs";
import { evaluateCalculated } from "../../core/formula/formula.mjs";
import { esc } from "../../core/html.mjs";

/** Its own world settings behind the "inv." and "loot." paths. */
const ASIDE = {
  inv: { key: "inventory", normalize: normalizeInventoryConfig, base: defaultInventoryConfig },
  loot: { key: "lootRules", normalize: normalizeLootRules, base: defaultLootRules }
};
/** Changing these touches no character's numbers: they save at once. */
const AT_ONCE = /^(general|fx)\./;
/** What Reset puts back, per section. */
const PARTS_OF = {
  "ps-general": ["general"], "ps-effects": ["fx"], "ps-fields": ["fields"], "ps-level": ["level"], "ps-resources": ["resources"], "ps-attributes": ["attributes", "attributePoints", "collapse"],
  "ps-calculated": ["calculated"], "ps-proficiencies": ["proficiencies"], "ps-rebirths": ["rebirthTiers"], "ps-other": ["otherStats"]
};

/**
 * The character sheet's rules (spec progression R44-R64; ADR 0018) as sections of the Buxa settings window
 * (settings-embed; docs/settings-rework-plan.md). What recalculates characters is a draft: Save checks it, shows who
 * is affected, writes the world setting, then recalculates every affected actor and syncs dnd5e labels. The rest
 * (names and numbers on the sheet, animations, inventory, loot) saves at once.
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
      window: { title: "BUXA.PS.Title" },
      actions: {
        add: BuxaProgressionSettings.#add, remove: BuxaProgressionSettings.#remove, open: BuxaProgressionSettings.#open,
        who: BuxaProgressionSettings.#who, whoRemove: BuxaProgressionSettings.#whoRemove
      }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/progression-settings.hbs` } };
    // A colour or icon picked on another page, the loot beams switch, another GM: taken in, the draft kept.
    static BXF_SUBSCRIPTIONS = [{ event: "setting.changed", parts: ["body"], filter: (app, p) => app.#take(p?.key) }];

    saved = deepClone(registry.get("progression"));
    draft = deepClone(this.saved);
    inv = deepClone(registry.get("inventory"));
    loot = deepClone(registry.get("lootRules"));
    errors = {};
    openEntry = {};
    #rest = async () => {};

    get bxfStateKey() { return "progression-settings"; }
    get bxfDirty() { return !deepEqual(this.draft, this.saved) || Object.entries(ASIDE).some(([k, a]) => Object.keys(this.errors).some((p) => p.startsWith(`${k}.`)) && !deepEqual(this[k], registry.get(a.key))); }
    get bxfProblems() { return Object.entries(this.errors).map(([path, msg]) => ({ sec: sectionOf(path), path, text: errorInWords(path, msg, this.draft, L) })); }

    /** A setting was written (here or elsewhere) → true when this editor must redraw. */
    #take(key) {
      if (key === "progression") {
        const now = registry.get("progression");
        if (deepEqual(now, this.saved)) return false;
        this.draft = merge3(this.saved, this.draft, now);
        this.saved = deepClone(now);
        return true;
      }
      const side = Object.keys(ASIDE).find((k) => ASIDE[k].key === key);
      if (!side || deepEqual(this[side], registry.get(key))) return false;
      this[side] = deepClone(registry.get(key));
      return true;
    }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const actors = (env.game.actors?.contents ?? []).filter((a) => a.type === "character" || a.type === "npc").map((a) => ({ id: a.id, name: a.name, type: a.type })).sort((a, b) => a.name.localeCompare(b.name));
      return { ...context, ...prepareSettingsView({ draft: this.draft, inv: this.inv, loot: this.loot, errors: this.errors, open: this.openEntry, localize: L, actors }) };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const root = this.element;
      this.#rest = pointerRest(root, this.bxfScope);
      const onEdit = (event) => {
        // "Who has it" → add a character or NPC (a select that adds and resets).
        const add = event.target.closest?.("[data-who-add]");
        if (add && event.type === "change" && add.value) return this.#setHolders(Number(add.dataset.whoAdd), (h) => ({ ...h, actors: [...new Set([...h.actors, add.value])] }));
        const el = event.target.closest?.("[data-path]");
        if (!el || !root.contains(el)) return undefined;
        const isChoice = el.tagName === "SELECT" || el.type === "checkbox" || el.type === "color";
        const path = el.dataset.path;
        if (event.type === "input" && (isChoice || this.#atOnce(path))) return undefined;
        return this.#set(path, coerce(el.type === "checkbox" ? el.checked : el.value, el.dataset.type ?? "text"), event.type === "change");
      };
      this.bxfScope.listen(root, "input", onEdit);
      this.bxfScope.listen(root, "change", onEdit);
      this.bxfScope.listen(root, "click", (e) => {
        const b = e.target.closest?.("[data-seg-path]");
        if (b && root.contains(b)) this.#set(b.dataset.segPath, b.dataset.segValue);
      });
      for (const key of Object.keys(LISTS)) {
        makeSortable(root, { list: `[data-slist="${key}"]`, item: "[data-sid]", handle: "[data-sgrip]", idOf: (el) => el.dataset.sid, scope: this.bxfScope,
          onDrop: (ids) => { this.draft = reorderEntries(this.draft, key, ids); this.render({ parts: ["body"] }); } });
      }
      // The grip also moves with the arrow keys.
      this.bxfScope.listen(root, "keydown", async (e) => {
        const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
        if (!step || !e.target.matches?.("[data-sgrip]")) return;
        e.preventDefault(); e.stopPropagation();
        const [id, list] = [e.target.closest("[data-sid]").dataset.sid, e.target.closest("[data-slist]").dataset.slist];
        this.draft = moveEntry(this.draft, list, id, step);
        await this.render({ parts: ["body"] });
        this.element.querySelector(`[data-slist="${list}"] > [data-sid="${CSS.escape(id)}"] [data-sgrip]`)?.focus();
      });
    }

    async _onRender(context, options) {
      await super._onRender(context, options);
      // ADR 0018: formula boxes, with the live answer for the first player character (the draft's formulas).
      enhanceFormulaBoxes(this.element, { names: formulaNames(this.draft), sample: this.#sample() });
    }

    #atOnce(path) { return AT_ONCE.test(path) || path.split(".")[0] in ASIDE; }

    /** done: the value is final (not a letter being typed); choices and renames change other parts of the page (R62). */
    async #set(path, value, done = true) {
      const [side, ...rest] = path.split(".");
      if (side in ASIDE) {
        this[side] = setPath(this[side], rest.join("."), value);
        await this.#saveAside(side);
      } else {
        this.draft = setPath(this.draft, path, value);
        if (this.#atOnce(path)) await this.#saveNow(path, value);
      }
      if (!done) return this.bxfAfter?.(this);
      await this.#rest();
      return this.render({ parts: ["body"] });
    }

    #clear(match) { this.errors = Object.fromEntries(Object.entries(this.errors).filter(([p]) => !match(p))); }

    /** Inventory or loot rules: written at once, unless a value is not allowed (it says so under its box). */
    async #saveAside(side) {
      const { key, normalize } = ASIDE[side];
      const { value, errors } = normalize(this[side]);
      this.#clear((p) => p.startsWith(`${side}.`));
      Object.assign(this.errors, errorsByPath(errors.map((e) => `${side}.${e}`)));
      if (errors.length) return false;
      this[side] = deepClone(value);
      return this.#write(key, value);
    }

    /** One value of the saved settings, the rest of the draft still waiting. */
    async #saveNow(path, value) {
      const { value: next, errors } = normalizeProgressionConfig(setPath(this.saved, path, value));
      this.#clear((p) => p === path);
      if (errors.length) { Object.assign(this.errors, errorsByPath(errors)); return; }
      this.saved = deepClone(next);
      await this.#write("progression", next);
    }

    async #write(key, value) {
      const res = await registry.set(key, value);
      if (!res.ok) { notices.error(L("BUXA.PS.SaveFailed")); return false; }
      for (const app of env.foundry.applications.instances.values()) if (app.document?.documentName === "Actor") app.render();
      return true;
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

    static #open(_e, el) {
      const { list, id } = el.dataset;
      this.openEntry = { ...this.openEntry, [list]: this.openEntry[list] === id ? null : id };
      this.render({ parts: ["body"] });
    }

    async bxfDiscard() {
      this.draft = deepClone(this.saved);
      for (const [k, a] of Object.entries(ASIDE)) this[k] = deepClone(registry.get(a.key));
      this.errors = {};
      await this.render({ parts: ["body"] });
    }

    /** The page's sections back to Buxa's own values (R63): what recalculates characters still waits for Save. */
    async bxfReset(sections) {
      const base = defaultProgressionConfig();
      for (const part of sections.flatMap((s) => PARTS_OF[s] ?? [])) {
        this.draft = setPath(this.draft, part, base[part]);
        if (AT_ONCE.test(`${part}.`)) await this.#saveNow(part, base[part]);
      }
      for (const [k, a] of Object.entries(ASIDE)) if (sections.includes(sectionOf(k))) { this[k] = a.base(); await this.#saveAside(k); }
      await this.render({ parts: ["body"] });
    }

    /** → false when something is not allowed (marked, its entry opened) or the GM said no. */
    async bxfSave() {
      const { value, errors } = normalizeProgressionConfig(this.draft);
      this.#clear((p) => !(p.split(".")[0] in ASIDE));
      Object.assign(this.errors, errorsByPath(errors));
      if (Object.keys(this.errors).length) {
        const [, list, i] = /^(resources|attributes|proficiencies\.entries)\.(\d+)\./.exec(Object.keys(this.errors)[0]) ?? [];
        const key = list?.split(".")[0];
        const entry = key === "proficiencies" ? this.draft.proficiencies.entries[i] : this.draft[key]?.[i];
        if (entry) this.openEntry = { ...this.openEntry, [key]: entry.id };
        await this.render({ parts: ["body"] });
        return false;
      }
      const actors = (env.game.actors?.contents ?? []).filter((a) => a.type === "character" || value.general.actorTypes.includes(a.type));
      const affected = configImpact(value, actors.map((a) => progression.impactInput(a)));
      if (affected.length) {
        const rows = affected.map((a) => `<li><b>${esc(a.name)}</b>: ${F("BUXA.PS.ImpactRow", { refunded: a.refunded, revoked: a.revoked })}</li>`).join("");
        const ok = await DialogV2.confirm({
          window: { title: L("BUXA.PS.ImpactTitle") }, classes: ["bxf", "bxf-dialog"],
          content: `<div class="bxf-dlg"><p>${F("BUXA.PS.ImpactText", { n: affected.length })}</p><ul>${rows}</ul></div>`,
          yes: { label: L("BUXA.PS.Save"), icon: "" }, no: { label: L("BUXA.Common.Cancel"), icon: "" }
        });
        if (!ok) return false;
      }
      const res = await registry.set("progression", value);
      if (!res.ok) { notices.error(L("BUXA.PS.SaveFailed")); return false; }
      this.saved = deepClone(value);
      this.draft = deepClone(value);
      for (const actor of actors) {
        await progression.recalc(actor);
        await progression.syncLabels(actor);
      }
      notices.info(L("BUXA.PS.Saved"));
      for (const app of env.foundry.applications.instances.values()) if (app.document?.documentName === "Actor") app.render();
      await this.render({ parts: ["body"] });
      return true;
    }
  };
}
