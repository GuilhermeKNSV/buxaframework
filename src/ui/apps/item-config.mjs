import { wireLooksDrag } from "./looks-drag.mjs";
import { createEffectInfo } from "../base/effect-info.mjs"; import { itemLookups } from "../sheets/item-lookups.mjs";
import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { isBuxaItem, isPickable } from "../base/buxa-items.mjs"; import { realJournals } from "../../core/journal/internal.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { buildEquipConfigView } from "./equip-config-context.mjs";
import { rarityColorVar, cleanRarity } from "../../core/rarity.mjs";
import { wireEquipConfig } from "./equip-config.mjs";
import { buildAttachView } from "./attach-config-context.mjs";
import { buildStorageView, wireStorageConfig } from "./storage-config.mjs";
import { wireAttachConfig } from "./attach-config.mjs";
import { buildSkillConfigView, wireSkillConfig } from "./skill-config.mjs";
import { isSkillKind, stripForKind } from "../../core/skills/skills.mjs";
import { deepClone } from "../../core/deep.mjs";
import { editableRules, clearedRules } from "../../core/items/many-edit.mjs"; import { withManyEdit } from "./item-config-many.mjs"; import { askClear, clearedTypeChange } from "./item-config-clear.mjs";
import { getPath, setPath, unsetPath, coerce, errorsByPath } from "../../core/forms.mjs";
import { ITEM_RULES_VERSION, validateItemRules, readItemRules } from "../../core/items/rules.mjs";
import { newDice, newIncrease, newEffect, removeEntry } from "../../core/items/rows.mjs";
import { prepareItemConfigView, previewSheetContext } from "./item-config-context.mjs";
import { wirePreviewEdit } from "./preview-edit.mjs";
import { wireShapeEditor } from "./shape-editor.mjs";
import { wireWritingEditor } from "./writing-editor.mjs"; import { worldAttributes, formulaWords } from "../base/formula-context.mjs";
import { wireLiveEdits } from "./item-live.mjs"; import { groupTabFor, groupEdit, wireGroupConfig } from "./group-config.mjs";
import { buildDiscoveryView, withLineLooks } from "./discovery-context.mjs";
import { followTemplate } from "../../core/items/template.mjs";
import { findCopies, saveForAll, askSaveForAll } from "./save-for-all.mjs";
import { buildConfigNav, dnaFitsView, dnaGrantsFor } from "./config-nav.mjs";
import { dnaGrantEdit } from "./dna-grant-config.mjs";
import { wireConfigFind } from "./config-find.mjs"; import { wireConfigWindow, foldsOf } from "./config-window.mjs"; import { stepValue } from "./config-pages.mjs";
import { chargeEdit } from "./charges-context.mjs"; import { limitsConfigView, limitsEdit } from "./limits-config.mjs"; import { plusPage, plusEdit, wirePlus } from "../options/plus-page.mjs"; import { dnaEdit } from "./dna-grant-config.mjs"; import { diceEdit } from "./dice-edit.mjs"; import { categoryTagsView, wireCategoryConfig } from "./category-config.mjs"; import { formConfigView, formEdit, wireFormConfig, formChoices } from "./form-config.mjs"; import { summonBodyOf, summonRuleView, summonRuleEdit } from "../summons/summon-rule.mjs"; import { linkOf } from "../base/links.mjs";
import { usedOf } from "../../core/items/uses.mjs";
import { ART_DEFAULT } from "./shape-context.mjs";
import { openGivePicker } from "../base/give-picker.mjs";
import { buildThingsView, wireThingsConfig, newThing } from "./item-things-config.mjs";
import { buildStackRowsView, wireStackRows } from "./item-stack-config.mjs";
import { isStack } from "../../core/effects/stacks.mjs";
import { shortLine } from "./effects-context.mjs";
import { giveLabel } from "../base/gives.mjs";
import { buildEvolutionConfigView, wireEvolutionConfig } from "./evolution-config.mjs";
import { evolutionService } from "../evolutions/evolution-service.mjs";
import { buildRoleplayView, roleplayEdit, wireRoleplayConfig } from "./roleplay-config.mjs";

/** Unsaved drafts survive closing the window (until saved or discarded), keyed by item uuid. */
const drafts = new Map();

/**
 * GM-only item configuration (spec R50–R52). The form is bound to an in-memory draft:
 * typing updates the draft only (no re-render), switching groups is pure DOM, and nothing is written
 * until Save, which validates first and goes through the write gateway.
 */
export function createItemConfigClass({ api }, BuxaAppMixin, { gateway, env, levelOf = () => null, itemDisplay = null, resourceChoices = null, getLayout = null, openArtEditor = null, effects = null }) {
  const fxInfo = createEffectInfo(env, { resourceLabel: (id) => resourceChoices?.().find((r) => r.id === id)?.label ?? id });
  const { HandlebarsApplicationMixin, ApplicationV2 } = api;

  const BuxaItemConfig = class BuxaItemConfig extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-item-config"],
      window: { resizable: true },
      position: { width: 1400, height: 800 },
      actions: {
        addDice: BuxaItemConfig.#addDice,
        addBonus: BuxaItemConfig.#addBonus,
        giveTarget: BuxaItemConfig.#giveTarget,
        addEffect: BuxaItemConfig.#addEffect,
        removeRow: BuxaItemConfig.#removeRow,
        ownership: BuxaItemConfig.#ownership,
        previewViewer: BuxaItemConfig.#previewViewer,
        togglePreview: BuxaItemConfig.#togglePreview,
        save: BuxaItemConfig.#save,
        saveForAll: BuxaItemConfig.#saveForAll,
        discard: BuxaItemConfig.#discard,
        clearItem: BuxaItemConfig.#clear
      }
    };

    static PARTS = {
      body: { template: `${TEMPLATE_ROOT}/item-config.hbs` },
      preview: { template: `${TEMPLATE_ROOT}/item-config-preview.hbs` }
    };

    /** Opens (or focuses) the configuration window for one item. GM only. */
    static open(item) {
      if (!env.game.user.isGM) return null;
      const id = `bxf-item-config-${item.uuid.replace(/\./g, "-")}`;
      const existing = env.foundry.applications.instances.get(id);
      if (existing) return existing.render({ force: true });
      return new BuxaItemConfig({ id, item }).render({ force: true });
    }

    item;
    draft;
    draftName;
    errors = {};
    dirty = false;
    previewViewer = "player";
    previewHidden = false;
    lastValid = null;
    #previewTimer = null;

    constructor(options) {
      super(options);
      this.item = options.item;
      const saved = drafts.get(this.draftKey);
      if (saved) Object.assign(this, saved, { errors: {} });
      else this.#resetDraft();
    }

    get title() {
      return env.game.i18n.format("BUXA.Config.Title", { name: this.draftName || this.item.name });
    }

    get bxfStateKey() {
      return `config:${this.item.uuid}`;
    }

    /** Where an unsaved draft is kept between openings (the many-items window keeps its own). */
    get draftKey() { return this.item.uuid; }

    #resetDraft() {
      // A new item starts from the world's new-item defaults (ADR 0015, items R94).
      this.draft = editableRules(this.item._source.flags?.[MODULE_ID]?.item, itemDisplay?.()?.newItem ?? {});
      this.styleOpen = this.animated = null;
      this.draftName = this.item.name;
      this.draftImg = this.item.img;
      this.lastValid = deepClone(this.draft);
      this.dirty = false; this.cleared = false;
      this.errors = {};
    }

    #remember() {
      this.dirty = true;
      // After a refused Save, each edit checks again: what was fixed leaves the footer without another Save.
      if (Object.keys(this.errors).length) this.errors = errorsByPath(this.#problems());
      drafts.set(this.draftKey, { draft: this.draft, draftName: this.draftName, draftImg: this.draftImg, dirty: true, cleared: this.cleared === true, manyClear: this.manyClear ?? null });
    }

    /** What keeps this draft from being saved. */
    #problems() {
      const problems = validateItemRules({ ...this.draft, schemaVersion: ITEM_RULES_VERSION });
      return this.draftName.trim() ? problems : [...problems, "name: the item needs a name"];
    }

    /** A refused Save opens the first problem. */
    async #refuse(problems) {
      this.errors = errorsByPath(problems);
      notices.warn(env.game.i18n.format("BUXA.Config.FixProblems", { count: problems.length }));
      await this.render({ parts: ["body", "preview"] });
      this.element?.querySelector("[data-cfg-problem]")?.click();
    }

    evoUi = { e: 0, q: 0 };

    /** World item: null. A character's copy: its actor, the world item's rules (if it came from one), uses spent. */
    #copyInfo() {
      const actor = this.item.parent;
      if (!actor) return null;
      const origin = this.item._source.flags?.[MODULE_ID]?.origin ?? this.item._source.flags?.[MODULE_ID]?.skill?.source; // skills: skill.source
      const template = origin ? env.foundry.utils.fromUuidSync(origin) : null;
      return {
        actorName: actor.name,
        templateRules: template && !template.parent ? readItemRules(template._source?.flags?.[MODULE_ID]?.item) : null,
        usageUsed: usedOf(this.draft, this.item._source.flags?.[MODULE_ID]?.usage),
        template
      };
    }

    #skillInfo(uuid) {
      const doc = env.foundry.utils.fromUuidSync?.(uuid);
      if (!doc) return null;
      // A compendium entry not loaded yet is only an index (no flags): trusted as a skill, details unknown.
      if (doc.pack && !doc.flags && !doc._source?.flags) return { name: doc.name, img: doc.img, kind: "magic", rarity: "common", moves: [], index: true };
      const rules = readItemRules(doc._source?.flags?.[MODULE_ID]?.item ?? doc.flags?.[MODULE_ID]?.item);
      return { name: doc.name, img: doc.img, kind: rules?.kind ?? null, rarity: cleanRarity(rules?.rarity, "common"), moves: rules?.moves ?? [], summonBody: summonBodyOf(doc) };
    }

    #native() { return { type: this.item.type, subtype: this.item._source?.system?.type?.value }; }

    #attributes() {
      const { CONFIG, game } = env;
      return worldAttributes() ?? Object.entries(CONFIG.DND5E?.abilities ?? {}).map(([key, a]) => ({ key, label: game.i18n.localize(a.label ?? key) }));
    }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const out = this.#context(context);
      out.cats = categoryTagsView(env, this.draft); out.limits = limitsConfigView(this.draft, { L: (k) => env.game.i18n.localize(k), F: (k, d) => env.game.i18n.format(k, d), resources: resourceChoices?.() ?? [], errors: this.errors }); out.plus = plusPage(env, this.draft, { errors: this.errors, resources: resourceChoices?.() ?? [], cats: out.cats.all }); out.formc = formConfigView(this.draft, { L: (k) => env.game.i18n.localize(k), F: (k, d) => env.game.i18n.format(k, d), resources: resourceChoices?.() ?? [], cats: out.cats.all, errors: this.errors, nameOf: (u) => env.foundry.utils.fromUuidSync?.(u)?.name ?? null, choices: formChoices(env, this.item, effects) }); out.sumc = summonRuleView(this.draft, { env, L: (k) => env.game.i18n.localize(k), F: (k, d) => env.game.i18n.format(k, d), resources: resourceChoices?.() ?? [] });
      Object.assign(out, groupTabFor(env, this.draft, { effects, resources: resourceChoices?.() ?? [], items: (env.game.items?.contents ?? []).filter(isBuxaItem).map((i) => ({ value: i.uuid, label: i.name })), sel: this.cmbSel ?? 0, errors: this.errors, postWords: formulaWords }, out));
      out.dnaFits = this.draft.kind === "dna" ? dnaFitsView(this.draft, env.game.settings.get(MODULE_ID, "progression")) : null;
      out.dnaGrants = !["dna", "effect"].includes(this.draft.kind) ? dnaGrantsFor(this.draft, env, this.errors) : null;
      const open = foldsOf(this.draftKey);
      out.disc.entries = withLineLooks(out.disc.entries, out.accessLines, open);
      out.nav = buildConfigNav({ ...out, many: Boolean(this.many) }, this.draft, { open, L: (k) => env.game.i18n.localize(k), F: (k, d) => env.game.i18n.format(k, d), errors: this.errors });
      return out;
    }

    #context(context) {
      return {
        ...context,
        previewHidden: this.previewHidden,
        // Owner 2026-11-27 (board 83): GM, on a world item or a copy of one.
        canSaveForAll: env.game.user.isGM && Boolean(this.#templateFor()),
        // Configure → Evolutions (board 70 D): not for an effect. On a copy someone owns, the GM also sees its progress.
        evoc: this.draft.kind !== "effect" ? buildEvolutionConfigView(this.draft, this.evoUi, {
          L: (k) => env.game.i18n.localize(k), F: (k, d) => env.game.i18n.format(k, d), errors: this.errors, journals: realJournals(env.game.journal).map((j) => ({ value: j.uuid, label: j.name, quest: j.flags?.[MODULE_ID]?.journal?.type === "quest" })).sort((a, b) => a.label.localeCompare(b.label)),
          resourceLabel: (id) => resourceChoices?.().find((r) => r.id === id)?.label ?? id,
          progressFlag: this.item.parent ? (this.item._source.flags?.[MODULE_ID]?.evolution ?? {}) : null,
          savedIds: new Set((readItemRules(this.item._source.flags?.[MODULE_ID]?.item)?.evolutions ?? []).map((x) => x.id))
        }) : null,
        // Configure → Roleplay (board 73 A): not for an effect.
        rpc: this.draft.kind !== "effect" ? buildRoleplayView(this.draft, { L: (k) => env.game.i18n.localize(k), errors: this.errors, journals: (env.game.journal?.contents ?? []).filter((j) => !j.flags?.[MODULE_ID]?.tree && j.flags?.[MODULE_ID]?.journal?.type !== "tournament").map((j) => ({ uuid: j.uuid, name: j.name, typeLabel: env.game.i18n.localize(`BUXA.Jr.Type.${j.flags?.[MODULE_ID]?.journal?.type ?? "writing"}`) })).sort((a, b) => a.name.localeCompare(b.name)) }) : null,
        // Configure → Equipment (M5-4).
        eqc: getLayout && !isSkillKind(this.draft.kind) ? buildEquipConfigView({ draft: this.draft, layout: getLayout(), native: this.#native(), img: this.draftImg ?? this.item.img, localize: (k) => env.game.i18n.localize(k), format: (k, d) => env.game.i18n.format(k, d) }) : null,
        // Configure → Effects (M5-6): not for an item that is itself an effect.
        // Bags (M6, board 25): any item but an effect can carry compartments.
        isSkill: isSkillKind(this.draft.kind),
        st: this.draft.kind !== "effect" && !isSkillKind(this.draft.kind) ? buildStorageView({ draft: this.draft, selected: this.bxfStoreSel, localize: (k) => env.game.i18n.localize(k), format: (k, d) => env.game.i18n.format(k, d), users: (env.game.users?.contents ?? []).filter((u) => !u.isGM).map((u) => ({ id: u.id, name: u.name })), itemChoices: (env.game.items?.contents ?? []).filter((i) => i.uuid !== this.item.uuid).map((i) => ({ value: i.uuid, label: i.name })).sort((a, b) => a.label.localeCompare(b.label)) }) : null,
        // Configure → Skills (board 57 A): what an item teaches and the slots it gives; a branch's moves.
        skc: buildSkillConfigView({ draft: this.draft, info: (uuid) => this.#skillInfo(uuid), localize: (k) => env.game.i18n.localize(k), format: (k, d) => env.game.i18n.format(k, d) }),
        att: effects && this.draft.kind !== "effect" ? buildAttachView({ draft: this.draft, effects: effects.list(), skill: isSkillKind(this.draft.kind), errors: this.errors, localize: (k) => env.game.i18n.localize(k), format: (k, d) => env.game.i18n.format(k, d) }) : null,
        stk: buildStackRowsView({ draft: this.draft, info: (uuid) => this.#skillInfo(uuid), localize: (k) => env.game.i18n.localize(k) }),
        things: buildThingsView({ draft: this.draft, info: (uuid) => this.#skillInfo(uuid), localize: (k) => env.game.i18n.localize(k), resources: resourceChoices?.() ?? [] }),
        disc: buildDiscoveryView({ draft: this.draft, attributes: this.#attributes(), copy: this.#copyInfo(), isGM: env.game.user.isGM, localize: (k) => env.game.i18n.localize(k), format: (k, d) => env.game.i18n.format(k, d) }),
        ...prepareItemConfigView({
          defaults: itemDisplay?.(),
          format: (k, d) => env.game.i18n.format(k, d),
          img: this.draftImg ?? this.item.img,
          transformChoices: (env.game.items?.contents ?? [])
            .filter((i) => i.type === this.item.type && i.uuid !== this.item.uuid && isPickable(i))
            .map((i) => ({ value: i.uuid, label: i.name }))
            .sort((a, b) => a.label.localeCompare(b.label)),
          draft: this.draft,
          styleOpen: this.styleOpen, animated: this.animated,
          resources: resourceChoices?.() ?? [],
          materialChoices: (env.game.items?.contents ?? []).filter((i) => i.uuid !== this.item.uuid && isBuxaItem(i)).map((i) => ({ value: i.uuid, label: i.name })).sort((a, b) => a.label.localeCompare(b.label)),
          name: this.draftName,
          attributes: this.#attributes(),
          errors: this.errors,
          dirty: this.dirty,
          localize: (k) => env.game.i18n.localize(k)
        })
      };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      fxInfo.wire(this.element, this.bxfScope);
      const onEdit = (event) => this.#onEdit(event);
      this.bxfScope.listen(this.element, "input", onEdit);
      this.bxfScope.listen(this.element, "change", onEdit);
      this.bxfScope.listen(this.element, "click", (event) => this.#onClick(event));
      // Board 84 A: Find a setting (Ctrl F in this window).
      const { go, here } = this.bxfNav = wireConfigWindow(this.element, { scope: this.bxfScope, open: () => foldsOf(this.draftKey) }); here();
      wireConfigFind(this.element, this.bxfScope, { L: (k) => env.game.i18n.localize(k), go });
      const set = (next) => { this.draft = next; this.#remember(); this.render({ parts: ["body", "preview"] }); };
      wireShapeEditor(this.element, { scope: this.bxfScope, get: () => this.draft, set });
      wireEquipConfig(this.element, { scope: this.bxfScope, get: () => this.draft, set, native: () => this.#native(),
        openArtEditor: (equipArt, apply) => openArtEditor?.({ name: this.draftName, img: this.draftImg ?? this.item.img, color: rarityColorVar(this.draft.rarity ?? "common"), equipArt, apply, weaponLike: this.item.type === "weapon" || ["rod", "wand"].includes(this.#native().subtype) }) });
      wireLooksDrag(this.element, { scope: this.bxfScope, get: () => this.draft, set });
      wireStorageConfig(this.element, { scope: this.bxfScope, get: () => this.draft, set, select: (id) => { this.bxfStoreSel = id; this.render(); }, selected: () => this.bxfStoreSel ?? null, warn: (k) => notices.warn(env.game.i18n.localize(k)), itemName: (uuid) => env.foundry.utils.fromUuidSync?.(uuid)?.name ?? null });
      wireGroupConfig(this.element, { scope: this.bxfScope, get: () => this.draft, set, select: (i) => { this.cmbSel = i; this.render({ parts: ["body", "preview"] }); }, selected: () => this.cmbSel ?? 0, newId: () => env.foundry.utils.randomID(8), L: (k) => env.game.i18n.localize(k), rowLabel: (p) => env.game.i18n.localize(`BUXA.Config.DicePurposeLabel.${p}`), firstResource: () => resourceChoices?.()?.[0]?.id ?? "" });
      wireSkillConfig(this.element, { scope: this.bxfScope, get: () => this.draft, set, warn: (k) => notices.warn(env.game.i18n.localize(k)) });
      wireEvolutionConfig(this.element, {
        scope: this.bxfScope, get: () => this.draft, set,
        ui: () => this.evoUi, select: (sel) => { this.evoUi = sel; }, newId: () => env.foundry.utils.randomID(10),
        L: (k) => env.game.i18n.localize(k),
        act: async (act, evo, quest) => {
          const svc = evolutionService()?.progress;
          if (!svc) return;
          const res = act === "approve" || act === "reset" ? await svc.judge(this.item, evo, quest, act)
            : await svc.decide(this.item, evo, act, { force: act === "unlock" });
          if (!res.ok) notices.warn(env.game.i18n.localize(`BUXA.Evo.Why.${res.reason}`));
          this.render({ parts: ["body"] });
        }
      });
      this.bxfScope.listen(this.element, "change", async (event) => {
        const box = event.target.closest?.("[data-evo-gm-value]");
        const evo = this.draft.evolutions?.[this.evoUi.e]?.id;
        if (!box || !evo) return;
        await evolutionService()?.progress.set(this.item, evo, box.dataset.evoGmValue, Number(box.value));
        this.render({ parts: ["body"] });
      });
      wireCategoryConfig(this.element, { scope: this.bxfScope, env, get: () => this.draft, set, warn: (k) => notices.warn(env.game.i18n.localize(k)) }); wireFormConfig(this.element, { scope: this.bxfScope, env, get: () => this.draft, set, pickImage: (current) => pickImage({ current }) }); wirePlus(this.element, { scope: this.bxfScope, edit: (path, v) => set(plusEdit(this.draft, path, v) ?? this.draft), pickGive: (a, c, f) => this.#pickGive(a, c, f) });
      wireRoleplayConfig(this.element, { scope: this.bxfScope, get: () => this.draft, set, pickImage: (current) => pickImage({ current }) });
      wireStackRows(this.element, { scope: this.bxfScope, get: () => this.draft, set, newId: () => env.foundry.utils.randomID(8), L: (k) => env.game.i18n.localize(k),
        stacks: () => (effects?.list?.() ?? []).filter((r) => isStack(r.effect)).map((r) => ({ uuid: r.uuid, name: r.name, img: r.img, rarity: r.rarity, line: shortLine(r.effect, { L: (k) => env.game.i18n.localize(k), F: (k, d) => env.game.i18n.format(k, d) }) })) });
      wireThingsConfig(this.element, { scope: this.bxfScope, env, get: () => this.draft, set, warn: (k) => notices.warn(env.game.i18n.localize(k)) });
      if (effects) wireAttachConfig(this.element, {
        scope: this.bxfScope, get: () => this.draft, set, effects: () => effects.list(), newId: () => env.foundry.utils.randomID(),
        renderPicker: (view) => env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/effects/attach-picker.hbs`, view),
        openList: () => effects.openList(), openEditor: (uuid) => effects.openEditor(uuid),
        localize: (k) => env.game.i18n.localize(k), format: (k, d) => env.game.i18n.format(k, d), warn: (t) => notices.warn(t)
      });
      if (!this.many) wireLiveEdits(this.element, {
        scope: this.bxfScope, item: this.item, gateway, env, getDraft: () => this.draft,
        setDraftQuiet: (next) => { this.draft = next; if (this.dirty) this.#remember(); },
        render: () => this.render({ parts: ["body", "preview"] })
      });
      this.bxfScope.listen(this.element, "click", (event) => {
        if (!event.target.closest?.("[data-follow-template]")) return;
        const info = this.#copyInfo();
        if (info?.templateRules) set(followTemplate(this.draft, info.templateRules));
      });
      // Board 118 A: write, move and unbox right on the live preview.
      if (!this.many) {
        this.bxfPe = wirePreviewEdit(this.element, { scope: this.bxfScope, get: () => this.draft, set, refresh: () => this.render({ parts: ["body", "preview"] }),
          openPage: (tab) => go(tab), newId: () => env.foundry.utils.randomID(), L: (k) => env.game.i18n.localize(k), doc: this.element.ownerDocument });
        this.bxfPe.useName(() => this.draftName ?? this.item.name);
      }
      wireWritingEditor(this.element, {
        scope: this.bxfScope, get: () => this.draft, set, newId: () => env.foundry.utils.randomID(),
        setItemImage: (img) => { this.draftImg = img; this.#remember(); this.render({ parts: ["body", "preview"] }); },
        pickImage: (current) => pickImage({ current }),
        styleOpen: { get: () => this.styleOpen, set: (p) => { this.styleOpen = p; } }, showAnimated: (on) => { this.animated = on; this.render({ parts: ["body"] }); }
      });
    }

    /** Segmented buttons and − / + steppers are clicks, applied through the same edit path. */
    #onClick(event) {
      const calls = event.target.closest?.("[data-sum-open]"); if (calls) return linkOf("summons")?.open(calls.dataset.sumOpen);
      const seg = event.target.closest?.("[data-seg-path]");
      if (seg && this.element.contains(seg)) return this.#apply(seg.dataset.segPath, seg.dataset.segValue, seg.dataset.segType ?? "text", true);
      const step = event.target.closest?.("[data-step-path]");
      if (step && this.element.contains(step)) {
        const path = step.dataset.stepPath;
        return this.#apply(path, String(stepValue(path, Number(getPath(this.draft, path)), Number(step.dataset.step))), "int", true);
      }
      return undefined;
    }

    /** Applies one field edit to the draft. Structural choices re-render; typing never does. */
    #onEdit(event) {
      const el = event.target.closest?.("[data-path]");
      if (!el || !this.element.contains(el)) return;
      const raw = el.type === "checkbox" ? el.checked : el.value;
      const isChoice = el.tagName === "SELECT" || el.type === "checkbox" || el.type === "radio" || el.type === "color";
      if (event.type === "input" && isChoice) return;
      this.#apply(el.dataset.path, raw, el.dataset.type ?? "text", isChoice);
    }

    #apply(path, raw, type, isChoice) {
      let rerender = isChoice;
      // "World default (X)" / "Default (X)": drop the item's or line's own value so it follows the world (ADR 0015).
      if (raw === "__default") {
        this.draft = unsetPath(this.draft, path.endsWith(".show.conditionMode") ? path.replace(/conditionMode$/, "condition") : path);
        this.#remember();
        this.render({ parts: ["body", "preview"] });
        return;
      }
      const de = chargeEdit(this.draft, path, raw, { resources: resourceChoices?.() ?? [], itemChoices: (env.game.items?.contents ?? []).filter(isBuxaItem).map((i) => ({ value: i.uuid, label: i.name })) }) || groupEdit(this.draft, path, raw) || diceEdit(this.draft, path, raw, { label: (p) => env.game.i18n.localize(`BUXA.Config.DicePurposeLabel.${p}`) }) || formEdit(this.draft, path, raw) || limitsEdit(this.draft, path, raw) || plusEdit(this.draft, path, raw) || dnaEdit(this.draft, path, raw) || summonRuleEdit(this.draft, path, raw);
      if (de) this.draft = de; else if (path === "name") this.draftName = String(raw);
      else if (path === "itemImg") this.draftImg = String(raw).trim() || this.item.img;
      else if (roleplayEdit(this.draft, path, raw)) this.draft = roleplayEdit(this.draft, path, raw);
      else if (dnaGrantEdit(this.draft, path, raw)) this.draft = dnaGrantEdit(this.draft, path, raw); // ADR 0017 phase 2
      else if (path === "requirement.on") this.draft = { ...this.draft, requirement: raw ? { level: 1 } : null };
      // ADR 0017: a DNA's "Fits in" fields toggle one by one.
      else if (path.startsWith("art.")) {
        // Art starts from the default transform; a field left empty while typing keeps the old value.
        const n = coerce(raw, "int");
        if (Number.isFinite(n)) this.draft = { ...this.draft, art: { ...ART_DEFAULT, ...(this.draft.art ?? {}), [path.slice(4)]: n } };
      }
      else if (path === "stack.on") {
        // The stack identity is generated once and kept; copies of this item share it (items R78).
        const key = this.draft.stack?.key ?? `stk${env.foundry.utils.randomID(12)}`;
        this.draft = { ...this.draft, stack: raw ? { key, max: this.draft.stack?.max ?? itemDisplay?.()?.newItem?.stackSize ?? 99 } : null };
      }
      else if (path.endsWith(".show.conditionMode")) {
        const base = path.slice(0, -".conditionMode".length);
        this.draft = setPath(this.draft, `${base}.condition`, raw === "custom" ? "" : raw);
      } else if (path.endsWith(".show.conditionText")) {
        this.draft = setPath(this.draft, path.replace(/conditionText$/, "condition"), String(raw));
        rerender = false;
      } else if (path.endsWith(".modifier.kind")) {
        const base = path.slice(0, -".kind".length);
        const first = this.#attributes()[0]?.key ?? "";
        this.draft = setPath(this.draft, base, raw === "none" ? { kind: "none" } : { kind: raw, key: first });
      } else if (path.endsWith(".mode") && path.startsWith("dice.")) {
        this.draft = setPath(this.draft, path, raw);
        const base = path.slice(0, -".mode".length);
        if (raw === "attribute" && !this.draft.dice[Number(base.split(".")[1])].countFrom) {
          this.draft = setPath(this.draft, `${base}.countFrom`, this.#attributes()[0]?.key ?? "");
        }
      } else if (path === "kind") {
        // Owner 2026-12-12: "Mob only" is an active skill kept out of every picker (only dragged onto an NPC).
        const { mobOnly: _m, ...rest } = this.draft;
        this.draft = raw === "mob" ? { ...rest, kind: "magic", mobOnly: true } : { ...rest, kind: String(raw) };
      } else {
        this.draft = setPath(this.draft, path, coerce(raw, type));
      }
      this.#remember();
      if (rerender) this.render({ parts: ["body", "preview"] });
      else {
        this.#markDirty();
        this.#schedulePreview();
      }
    }

    /** Typing redraws only the preview, a moment after the last keystroke (never the form being typed in). */
    #schedulePreview() {
      this.#previewTimer?.();
      this.#previewTimer = this.bxfScope?.timeout(() => this.render({ parts: ["preview"] }), 200) ?? null;
    }

    async _onRender(context, options) { await super._onRender(context, options); this.bxfPe?.after(); this.bxfNav?.here(); }

    async _preparePartContext(partId, context, options) {
      const part = await super._preparePartContext(partId, context, options);
      if (partId !== "preview") return part;
      const { game, CONFIG, foundry } = env;
      const item = this.item;
      const actor = item.actor;
      const weight = item.system?.weight?.value ?? item.system?.weight;
      const preview = previewSheetContext({
        draft: this.draft,
        lastValid: this.lastValid,
        name: this.draftName,
        viewer: this.previewViewer,
        item: {
          img: this.draftImg ?? item.img,
          typeName: game.i18n.localize(CONFIG.Item.typeLabels?.[item.type] ?? item.type),
          native: this.#native(),
          weight: typeof weight === "number" ? weight : null,
          usageFlag: item._source.flags?.[MODULE_ID]?.usage,
          actor: actor ? { abilities: Object.fromEntries(Object.entries(actor.system.abilities ?? {}).map(([k, a]) => [k, { value: a.value, mod: a.mod }])), level: levelOf(actor) } : null
        },
        defaults: itemDisplay?.(),
        // The effects this draft attaches show in the preview too (owner 2026-11-12).
        effectInfo: fxInfo.info, attributeLabel: fxInfo.attribute, skillInfo: (uuid) => this.#skillInfo(uuid), lookups: itemLookups(env), resourceLabel: (id) => resourceChoices?.().find((r) => r.id === id)?.label ?? id, materialName: (uuid) => env.foundry.utils.fromUuidSync(uuid)?.name ?? null,
        gmTags: game.settings.get(MODULE_ID, "gmTags") !== false,
        localize: (k) => game.i18n.localize(k),
        format: (k, d) => game.i18n.format(k, d),
        targetLabel: giveLabel
      });
      if (!preview.stale) this.lastValid = deepClone(this.draft);
      const sheetHtml = await foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/item-sheet.hbs`, { ...preview.sheet, peEdit: !this.many });
      return { ...part, sheetHtml, stale: preview.stale, viewerPlayer: this.previewViewer === "player", previewHidden: this.previewHidden };
    }

    #markDirty() {
      const status = this.element.querySelector("[data-bxf-status]"), n = Object.keys(this.errors).length;
      if (status) status.textContent = n ? `${env.game.i18n.localize("BUXA.Config.Status.errors")} (${n})` : env.game.i18n.localize("BUXA.Config.Status.dirty");
      if (!n) this.element.querySelector("[data-cfg-problem]")?.remove();
    }

    #newId() {
      return env.foundry.utils.randomID(8);
    }

    static #addDice() {
      this.draft = { ...this.draft, dice: [...this.draft.dice, newDice(this.#newId())] };
      this.#remember();
      this.render({ parts: ["body", "preview"] });
    }

    /** Board 65 A: "+ Give" opens the picker of everything an item can give; picking adds the row. */
    static #addBonus(_e, target) {
      this.#pickGive(target, null, (entry) => {
        if (entry.thing) { this.draft = { ...this.draft, things: [...(this.draft.things ?? []), newThing(this.#newId(), entry.thing)] }; return; }
        const row = { ...newIncrease(this.#newId(), entry.target.key), target: entry.target };
        this.draft = { ...this.draft, increases: [...this.draft.increases, row] };
      }, true);
    }

    /** Clicking a row's target opens the same picker to change it (a stat that is flat only drops a percent). */
    static #giveTarget(_e, target) {
      const path = target.dataset.path;
      const cur = getPath(this.draft, `${path}.target`);
      this.#pickGive(target, cur, (entry) => {
        this.draft = setPath(this.draft, `${path}.target`, entry.target);
        if (entry.flatOnly) this.draft = setPath(this.draft, `${path}.mode`, "flat");
        if (entry.noAmount) this.draft = setPath(this.draft, `${path}.value`, 1);
      });
    }

    #pickGive(anchor, current, apply, withThings = false) {
      const L = (k) => env.game.i18n.localize(k);
      openGivePicker({
        root: this.element, anchor, scope: this.bxfScope, current, title: L("BUXA.Gives.Search"),
        things: withThings && this.draft.kind !== "effect" ? { cap: L("BUXA.Gives.Group.things"), item: L("BUXA.Gives.Thing.item"), skill: L("BUXA.Gives.Thing.skill"), effect: L("BUXA.Gives.Thing.effect"), resource: L("BUXA.Gives.Thing.resource"), sub: L("BUXA.Gives.ThingSub") } : null,
        onPick: (entry) => { apply(entry); this.#remember(); this.render({ parts: ["body", "preview"] }); }
      });
    }

    static #addEffect() {
      this.draft = { ...this.draft, effects: [...this.draft.effects, newEffect(this.#newId())] };
      this.#remember();
      this.render({ parts: ["body", "preview"] });
    }

    static #removeRow(event, target) {
      // A line-style panel open on that list closes with it (owner 2026-11-29: the removed row came back).
      if (this.styleOpen?.startsWith(`${target.dataset.list}.`)) this.styleOpen = null; this.draft = removeEntry(this.draft, target.dataset.list, target.dataset.id);
      this.#remember();
      this.render({ parts: ["body", "preview"] });
    }

    // Owner 2026-12-12: Configure Ownership left the right-click menu; it is here, on the world item.
    static #ownership() { const t = this.#templateFor(); if (t) new env.foundry.applications.apps.DocumentOwnershipConfig({ document: t }).render({ force: true }); else notices.info(env.game.i18n.localize("BUXA.Config.OwnershipNone")); }

    static #previewViewer(event, target) { const v = target.dataset.viewer; this.previewViewer = v === "gm" ? "gm" : "player"; this.render({ parts: ["preview"] }); }

    static #togglePreview() {
      this.previewHidden = !this.previewHidden;
      const width = this.position.width + (this.previewHidden ? -400 : 400);
      this.setPosition({ width: Math.max(640, width) });
      this.render({ parts: ["body", "preview"] });
    }

    static async #save() {
      const problems = this.#problems();
      if (problems.length) return this.#refuse(problems);
      this.errors = {};
      // Owner 2026-12-13 ("Items list always wins"): the GM saving a copy saves its Items-list item and every copy.
      const linked = this.item.parent && env.game.user.isGM ? this.#templateFor() : null; if (linked) return this.#pushAll(linked, true);
      this.draftName = this.draftName.trim();
      const rules = { ...stripForKind(this.draft), schemaVersion: ITEM_RULES_VERSION };
      const oldRules = readItemRules(this.item._source.flags?.[MODULE_ID]?.item);
      const res = await gateway.updateFlag(this.item, "item", () => rules, { context: { action: "item-config" } });
      if (!res.ok) return this.render({ parts: ["body", "preview"] });
      // A world item: its copies follow every rule they did not change themselves (items R63), wherever they are
      // (owner 2026-11-27: inventories, tokens, loot on the map, bags, corpses — the same finder as Save for all).
      if (!this.item.parent && !this.item.pack && env.game.user.isGM && oldRules) {
        const r = await saveForAll({ env, gateway, template: this.item, next: { rules, name: this.draftName, img: this.draftImg || this.item.img }, oldRules, force: true });
        if (r.changed) notices.info(env.game.i18n.format("BUXA.Disc.CopiesUpdated", { n: r.changed }));
      }
      const docChanges = {};
      if (this.draftName !== this.item.name) docChanges.name = this.draftName;
      if (this.draftImg && this.draftImg !== this.item.img) docChanges.img = this.draftImg;
      if (this.cleared) Object.assign(docChanges, clearedTypeChange(env, this.item, rules));
      if (Object.keys(docChanges).length) await gateway.update(this.item, docChanges);
      drafts.delete(this.draftKey);
      this.dirty = false; this.cleared = false;
      notices.info(env.game.i18n.format("BUXA.Config.Saved", { name: this.draftName }));
      return this.render({ parts: ["body", "preview"] });
    }

    /** The world item behind this window: the item itself, or the one this copy came from. */
    #templateFor() {
      if (!this.item.parent) return this.item.pack ? null : this.item;
      const origin = this.item._source.flags?.[MODULE_ID]?.origin ?? this.item._source.flags?.[MODULE_ID]?.skill?.source; // skills: skill.source
      const t = origin ? env.foundry.utils.fromUuidSync(origin) : null;
      return t && !t.parent && !t.pack ? t : null;
    }

    /**
     * Save for all (owner 2026-11-27, board 83): these rules, name and picture go to the world item and every copy of
     * it (inventories, tokens, loot on the map, bags, corpses). Asks first, with where they are; copies with their own
     * changes are only overwritten when the GM ticks it.
     */
    static async #saveForAll() {
      const template = this.#templateFor();
      if (!template || !env.game.user.isGM) return;
      const problems = this.#problems();
      if (problems.length) return this.#refuse(problems);
      this.errors = {};
      const oldRules = readItemRules(template._source.flags?.[MODULE_ID]?.item);
      const pick = await askSaveForAll(env, { name: this.draftName, where: findCopies(env, template.uuid, oldRules) });
      if (pick) return this.#pushAll(template, pick.force);
    }

    /** These rules, name and picture to the world item, then to every copy (this one included when it is a copy). */
    async #pushAll(template, force) {
      const L = (k) => env.game.i18n.localize(k), F = (k, d) => env.game.i18n.format(k, d);
      const oldRules = readItemRules(template._source.flags?.[MODULE_ID]?.item);
      this.draftName = this.draftName.trim();
      const rules = { ...stripForKind(this.draft), schemaVersion: ITEM_RULES_VERSION };
      // The world item first, then every copy (this one included when it is a copy).
      const w = await gateway.updateFlag(template, "item", () => rules, { context: { action: "item-save-for-all" } });
      if (!w.ok) return notices.error(L("BUXA.SaveAll.Failed"));
      const doc = {};
      if (this.draftName !== template.name) doc.name = this.draftName;
      if (this.draftImg && this.draftImg !== template.img) doc.img = this.draftImg;
      // Clear item: the world item drops its old dnd5e type too (as Save does for this item).
      if (this.cleared) Object.assign(doc, clearedTypeChange(env, template, rules));
      if (Object.keys(doc).length) await gateway.update(template, doc);
      const res = await saveForAll({ env, gateway, template, next: { rules, name: this.draftName, img: this.draftImg || template.img }, oldRules, force, mine: this.item.uuid });
      drafts.delete(this.draftKey);
      this.dirty = false; this.cleared = false;
      if (res.failed) notices.warn(F("BUXA.SaveAll.Partly", { n: res.changed + 1, failed: res.failed }));
      else notices.info(F("BUXA.SaveAll.Done", { n: res.changed + 1, name: this.draftName }));
      this.#resetDraft();
      return this.render({ parts: ["body", "preview"] });
    }

    /** Clear item (owner 2026-12-05): the draft becomes a new item's; Save writes it, Discard brings it back. */
    static async #clear() { const mode = await askClear(env, this.items?.length ?? 1); if (mode) this.clearDraft(mode); }
    clearDraft(mode) {
      this.draft = clearedRules(this.draft, mode, itemDisplay?.()?.newItem ?? {});
      if (mode === "all") { this.draftName = env.CONFIG.Item.documentClass.defaultName?.({ type: this.item.type }) ?? this.item.name; this.draftImg = env.CONFIG.Item.documentClass.DEFAULT_ICON ?? this.item.img; }
      this.errors = {}; this.cleared = true; this.#remember(); this.render({ parts: ["body", "preview"] });
    }
    static #discard() {
      drafts.delete(this.draftKey);
      this.#resetDraft();
      this.render({ parts: ["body", "preview"] });
    }
  };
  return withManyEdit(BuxaItemConfig, { env, gateway, itemDisplay, saveForAll, drafts });
}
