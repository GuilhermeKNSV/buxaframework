import { wireLooksDrag } from "./looks-drag.mjs";
import { createEffectInfo } from "../base/effect-info.mjs";
import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { isBuxaItem } from "../base/buxa-items.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { buildEquipConfigView } from "./equip-config-context.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { wireEquipConfig } from "./equip-config.mjs";
import { buildAttachView } from "./attach-config-context.mjs";
import { buildStorageView, wireStorageConfig } from "./storage-config.mjs";
import { wireAttachConfig } from "./attach-config.mjs";
import { buildSkillConfigView, wireSkillConfig } from "./skill-config.mjs";
import { isSkillKind, stripForKind } from "../../core/skills/skills.mjs";
import { deepClone } from "../../core/deep.mjs";
import { editableRules, clearedRules } from "../../core/items/many-edit.mjs"; import { withManyEdit } from "./item-config-many.mjs"; import { askClear, clearedTypeChange } from "./item-config-clear.mjs";
import { getPath, setPath, unsetPath, coerce, errorsByPath } from "../../core/forms.mjs";
import { ITEM_RULES_VERSION, validateItemRules } from "../../core/items/rules.mjs";
import { newDice, newIncrease, newEffect, removeEntry } from "../../core/items/rows.mjs";
import { prepareItemConfigView, previewSheetContext } from "./item-config-context.mjs";
import { wireShapeEditor } from "./shape-editor.mjs";
import { wireWritingEditor } from "./writing-editor.mjs"; import { worldAttributes } from "../base/formula-context.mjs";
import { wireLiveEdits } from "./item-live.mjs";
import { buildDiscoveryView } from "./discovery-context.mjs";
import { followTemplate } from "../../core/items/template.mjs";
import { findCopies, saveForAll, askSaveForAll } from "./save-for-all.mjs";
import { buildConfigNav, dnaFitsView, dnaGrantsFor } from "./config-nav.mjs";
import { dnaGrantEdit } from "./dna-grant-config.mjs";
import { wireConfigFind } from "./config-find.mjs";
import { chargeEdit } from "./charges-context.mjs"; import { diceEdit } from "./dice-edit.mjs"; import { previewSource, rewardCardView, rewardCardEdit } from "./evolution-preview.mjs"; import { categoryTagsView, wireCategoryConfig } from "./category-config.mjs"; import { formConfigView, formEdit, wireFormConfig, formChoices } from "./form-config.mjs"; import { summonRuleView, summonRuleEdit } from "../summons/summon-config.mjs"; import { useItemEdit } from "./use-item.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { ART_DEFAULT } from "./shape-context.mjs";
import { openGivePicker } from "../base/give-picker.mjs";
import { buildThingsView, wireThingsConfig, newThing } from "./item-things-config.mjs";
import { buildStackRowsView, wireStackRows } from "./item-stack-config.mjs";
import { isStack } from "../../core/effects/stacks.mjs";
import { shortLine } from "./effects-context.mjs";
import { giveLabel } from "../base/gives.mjs";
import { buildEvolutionConfigView, wireEvolutionConfig, rewardDraft, rewardBack } from "./evolution-config.mjs";
import { evolutionService } from "../evolutions/evolution-service.mjs";
import { buildRoleplayView, roleplayEdit, wireRoleplayConfig } from "./roleplay-config.mjs";

/** Unsaved drafts survive closing the window (until saved or discarded), keyed by item uuid. */
const drafts = new Map();

/**
 * GM-only item configuration (spec R50–R52). The form is bound to an in-memory draft:
 * typing updates the draft only (no re-render), switching groups is pure DOM, and nothing is written
 * until Save, which validates first and goes through the write gateway.
 */
export function createItemConfigClass({ api }, BuxaAppMixin, { gateway, env, itemDisplay = null, resourceChoices = null, getLayout = null, openArtEditor = null, effects = null }) {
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
        gotoAccess: BuxaItemConfig.#gotoAccess,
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
    previewHidden = false; previewEvo = "now"; // board 94: the preview shows the item now, or once evolved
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
      this.styleOpen = null;
      this.draftName = this.item.name;
      this.draftImg = this.item.img;
      this.lastValid = deepClone(this.draft);
      this.dirty = false; this.cleared = false;
      this.errors = {};
    }

    #remember() {
      this.dirty = true;
      // While a reward is being edited the window's draft is the reward; the kept draft is always the whole item.
      const draft = this.rewardEdit ? rewardBack(this.rewardEdit.base, this.rewardEdit.e, this.draft) : this.draft;
      drafts.set(this.draftKey, { draft, draftName: this.draftName, draftImg: this.draftImg, dirty: true });
    }

    /** Board 70 D: the reward of evolution e is edited with the Function cards (the draft is swapped while it is). */
    #editReward(e) {
      if (this.rewardEdit) this.#rewardDone();
      this.rewardEdit = { e, base: this.draft }; this.previewEvo = "evolved";
      this.draft = rewardDraft(this.draft, e);
      this.render({ parts: ["body", "preview"] }).then(() => this.element?.querySelector('.bxf-config__group[data-bxf-tab^="fn-"]')?.click());
    }
    #rewardDone() {
      if (!this.rewardEdit) return;
      this.draft = rewardBack(this.rewardEdit.base, this.rewardEdit.e, this.draft);
      this.rewardEdit = null;
    }
    evoUi = { e: 0, q: 0 };
    rewardEdit = null;

    /** World item: null. A character's copy: its actor, the world item's rules (if it came from one), uses spent. */
    #copyInfo() {
      const actor = this.item.parent;
      if (!actor) return null;
      const origin = this.item._source.flags?.[MODULE_ID]?.origin;
      const template = origin ? env.foundry.utils.fromUuidSync(origin) : null;
      return {
        actorName: actor.name,
        templateRules: template && !template.parent ? readItemRules(template._source?.flags?.[MODULE_ID]?.item) : null,
        usageUsed: this.item._source.flags?.[MODULE_ID]?.usage?.used ?? 0,
        template
      };
    }

    #skillInfo(uuid) {
      const doc = env.foundry.utils.fromUuidSync?.(uuid);
      if (!doc) return null;
      // A compendium entry not loaded yet is only an index (no flags): trusted as a skill, details unknown.
      if (doc.pack && !doc.flags && !doc._source?.flags) return { name: doc.name, img: doc.img, kind: "magic", rarity: "common", moves: [], index: true };
      const rules = readItemRules(doc._source?.flags?.[MODULE_ID]?.item ?? doc.flags?.[MODULE_ID]?.item);
      return { name: doc.name, img: doc.img, kind: rules?.kind ?? null, rarity: rules?.rarity ?? "common", moves: rules?.moves ?? [] };
    }

    #native() { return { type: this.item.type, subtype: this.item._source?.system?.type?.value }; }

    #attributes() {
      const { CONFIG, game } = env;
      return worldAttributes() ?? Object.entries(CONFIG.DND5E?.abilities ?? {}).map(([key, a]) => ({ key, label: game.i18n.localize(a.label ?? key) }));
    }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const out = this.#context(context);
      out.cats = categoryTagsView(env, this.draft); out.formc = formConfigView(this.draft, { L: (k) => env.game.i18n.localize(k), F: (k, d) => env.game.i18n.format(k, d), resources: resourceChoices?.() ?? [], cats: out.cats.all, errors: this.errors, nameOf: (u) => env.foundry.utils.fromUuidSync?.(u)?.name ?? null, choices: formChoices(env, this.item, effects) }); out.sumc = summonRuleView(this.draft, { env, L: (k) => env.game.i18n.localize(k), resources: resourceChoices?.() ?? [] });
      out.dnaFits = this.draft.kind === "dna" ? dnaFitsView(this.draft, env.game.settings.get(MODULE_ID, "progression")) : null;
      out.dnaGrants = !["dna", "effect"].includes(this.draft.kind) ? dnaGrantsFor(this.draft, env, this.errors) : null;
      // Board 84 A: the left list from what this item uses.
      out.nav = buildConfigNav(out, this.draft, { L: (k) => env.game.i18n.localize(k), F: (k, d) => env.game.i18n.format(k, d), errors: this.errors });
      return out;
    }

    #context(context) {
      return {
        ...context,
        previewHidden: this.previewHidden,
        // Owner 2026-11-27 (board 83): GM, on a world item or a copy of one.
        canSaveForAll: env.game.user.isGM && Boolean(this.#templateFor()),
        // Configure → Evolutions (board 70 D): not for an effect. On a copy someone owns, the GM also sees its progress.
        evoc: this.draft.kind !== "effect" ? buildEvolutionConfigView(this.rewardEdit?.base ?? this.draft, this.evoUi, {
          L: (k) => env.game.i18n.localize(k), F: (k, d) => env.game.i18n.format(k, d), errors: this.errors, journals: (env.game.journal?.contents ?? []).filter((j) => !j.flags?.[MODULE_ID]?.tree).map((j) => ({ value: j.uuid, label: j.name, quest: j.flags?.[MODULE_ID]?.journal?.type === "quest" })).sort((a, b) => a.label.localeCompare(b.label)),
          resourceLabel: (id) => resourceChoices?.().find((r) => r.id === id)?.label ?? id,
          progressFlag: this.item.parent ? (this.item._source.flags?.[MODULE_ID]?.evolution ?? {}) : null,
          savedIds: new Set((readItemRules(this.item._source.flags?.[MODULE_ID]?.item)?.evolutions ?? []).map((x) => x.id))
        }) : null,
        // Configure → Roleplay (board 73 A): not for an effect.
        rpc: this.draft.kind !== "effect" ? buildRoleplayView(this.draft, { L: (k) => env.game.i18n.localize(k), errors: this.errors, journals: (env.game.journal?.contents ?? []).filter((j) => !j.flags?.[MODULE_ID]?.tree && j.flags?.[MODULE_ID]?.journal?.type !== "tournament").map((j) => ({ uuid: j.uuid, name: j.name, typeLabel: env.game.i18n.localize(`BUXA.Jr.Type.${j.flags?.[MODULE_ID]?.journal?.type ?? "writing"}`) })).sort((a, b) => a.name.localeCompare(b.name)) }) : null,
        rewardEdit: this.rewardEdit ? rewardCardView({ draft: this.draft, name: this.rewardEdit.base.evolutions?.[this.rewardEdit.e]?.name ?? "", branch: this.draft.kind === "branch", choices: (env.game.items?.contents ?? []).filter((i) => i.type === this.item.type && i.uuid !== this.item.uuid && isBuxaItem(i)).map((i) => ({ value: i.uuid, label: i.name })).sort((a, b) => a.label.localeCompare(b.label)), itemOf: (u) => this.#itemOf(u), L: (k) => env.game.i18n.localize(k) }) : null,
        // Configure → Equipment (M5-4).
        eqc: getLayout && !isSkillKind(this.draft.kind) ? buildEquipConfigView({ draft: this.draft, layout: getLayout(), native: this.#native(), img: this.draftImg ?? this.item.img, localize: (k) => env.game.i18n.localize(k), format: (k, d) => env.game.i18n.format(k, d) }) : null,
        // Configure → Effects (M5-6): not for an item that is itself an effect.
        // Bags (M6, board 25): any item but an effect can carry compartments.
        isSkill: isSkillKind(this.draft.kind),
        st: this.draft.kind !== "effect" && !isSkillKind(this.draft.kind) ? buildStorageView({ draft: this.draft, selected: this.bxfStoreSel, localize: (k) => env.game.i18n.localize(k), format: (k, d) => env.game.i18n.format(k, d), users: (env.game.users?.contents ?? []).filter((u) => !u.isGM).map((u) => ({ id: u.id, name: u.name })), itemChoices: (env.game.items?.contents ?? []).filter((i) => i.uuid !== this.item.uuid).map((i) => ({ value: i.uuid, label: i.name })).sort((a, b) => a.label.localeCompare(b.label)) }) : null,
        // Configure → Skills (board 57 A): what an item teaches and the slots it gives; a branch's moves.
        skc: buildSkillConfigView({ draft: this.draft, info: (uuid) => this.#skillInfo(uuid), localize: (k) => env.game.i18n.localize(k), format: (k, d) => env.game.i18n.format(k, d) }),
        att: effects && this.draft.kind !== "effect" ? buildAttachView({ draft: this.draft, effects: effects.list(), localize: (k) => env.game.i18n.localize(k), format: (k, d) => env.game.i18n.format(k, d) }) : null,
        stk: buildStackRowsView({ draft: this.draft, info: (uuid) => this.#skillInfo(uuid), localize: (k) => env.game.i18n.localize(k) }),
        things: buildThingsView({ draft: this.draft, info: (uuid) => this.#skillInfo(uuid), localize: (k) => env.game.i18n.localize(k), resources: resourceChoices?.() ?? [] }),
        disc: buildDiscoveryView({ draft: this.draft, attributes: this.#attributes(), copy: this.#copyInfo(), isGM: env.game.user.isGM, localize: (k) => env.game.i18n.localize(k), format: (k, d) => env.game.i18n.format(k, d) }),
        ...prepareItemConfigView({
          defaults: itemDisplay?.(),
          format: (k, d) => env.game.i18n.format(k, d),
          img: this.draftImg ?? this.item.img,
          transformChoices: (env.game.items?.contents ?? [])
            .filter((i) => i.type === this.item.type && i.uuid !== this.item.uuid && isBuxaItem(i))
            .map((i) => ({ value: i.uuid, label: i.name }))
            .sort((a, b) => a.label.localeCompare(b.label)),
          draft: this.draft,
          styleOpen: this.styleOpen,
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
      wireConfigFind(this.element, this.bxfScope, { L: (k) => env.game.i18n.localize(k) });
      const set = (next) => { this.draft = next; this.#remember(); this.render({ parts: ["body", "preview"] }); };
      wireShapeEditor(this.element, { scope: this.bxfScope, get: () => this.draft, set });
      wireEquipConfig(this.element, { scope: this.bxfScope, get: () => this.draft, set, native: () => this.#native(),
        openArtEditor: (equipArt, apply) => openArtEditor?.({ name: this.draftName, img: this.draftImg ?? this.item.img, color: rarityColorVar(this.draft.rarity ?? "common"), equipArt, apply, weaponLike: this.item.type === "weapon" || ["rod", "wand"].includes(this.#native().subtype) }) });
      wireLooksDrag(this.element, { scope: this.bxfScope, get: () => this.draft, set });
      wireStorageConfig(this.element, { scope: this.bxfScope, get: () => this.draft, set, select: (id) => { this.bxfStoreSel = id; this.render(); }, selected: () => this.bxfStoreSel ?? null, warn: (k) => notices.warn(env.game.i18n.localize(k)), itemName: (uuid) => env.foundry.utils.fromUuidSync?.(uuid)?.name ?? null });
      wireSkillConfig(this.element, { scope: this.bxfScope, get: () => this.draft, set, warn: (k) => notices.warn(env.game.i18n.localize(k)) });
      wireEvolutionConfig(this.element, {
        scope: this.bxfScope, get: () => this.rewardEdit?.base ?? this.draft,
        set: (next) => { if (this.rewardEdit) this.#rewardDone(); this.draft = next; this.#remember(); this.render({ parts: ["body", "preview"] }); },
        ui: () => this.evoUi, select: (sel) => { this.evoUi = sel; }, newId: () => env.foundry.utils.randomID(10),
        editReward: (e) => this.#editReward(e), L: (k) => env.game.i18n.localize(k),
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
        const evo = (this.rewardEdit?.base ?? this.draft).evolutions?.[this.evoUi.e]?.id;
        if (!box || !evo) return;
        await evolutionService()?.progress.set(this.item, evo, box.dataset.evoGmValue, Number(box.value));
        this.render({ parts: ["body"] });
      });
      this.bxfScope.listen(this.element, "click", (event) => {
        if (!event.target.closest?.("[data-evo-reward-done]")) return;
        this.#rewardDone();
        this.#remember();
        this.render({ parts: ["body", "preview"] }).then(() => this.element?.querySelector('.bxf-config__group[data-bxf-tab="evolutions"]')?.click());
      });
      wireCategoryConfig(this.element, { scope: this.bxfScope, env, get: () => this.draft, set, warn: (k) => notices.warn(env.game.i18n.localize(k)) }); wireFormConfig(this.element, { scope: this.bxfScope, get: () => this.draft, set, pickImage: (current) => pickImage({ current }) });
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
      wireWritingEditor(this.element, {
        scope: this.bxfScope, get: () => this.draft, set, newId: () => env.foundry.utils.randomID(),
        setItemImage: (img) => { this.draftImg = img; this.#remember(); this.render({ parts: ["body", "preview"] }); },
        pickImage: (current) => pickImage({ current }),
        styleOpen: { get: () => this.styleOpen, set: (p) => { this.styleOpen = p; } }
      });
    }

    /** Segmented buttons and − / + steppers are clicks, applied through the same edit path. */
    #onClick(event) {
      const seg = event.target.closest?.("[data-seg-path]");
      if (seg && this.element.contains(seg)) return this.#apply(seg.dataset.segPath, seg.dataset.segValue, seg.dataset.segType ?? "text", true);
      const step = event.target.closest?.("[data-step-path]");
      if (step && this.element.contains(step)) {
        const path = step.dataset.stepPath;
        const current = Number(getPath(this.draft, path));
        const next = (Number.isFinite(current) ? current : 0) + Number(step.dataset.step);
        return this.#apply(path, String(next), "int", true);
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
      const de = (this.rewardEdit && rewardCardEdit(this.draft, path, raw)) || diceEdit(this.draft, path, raw, { label: (p) => env.game.i18n.localize(`BUXA.Config.DicePurposeLabel.${p}`) }) || formEdit(this.draft, path, raw) || summonRuleEdit(this.draft, path, raw) || useItemEdit(this.draft, path, raw);
      if (de) this.draft = de; else if (path === "name") this.draftName = String(raw);
      else if (path === "itemImg") this.draftImg = String(raw).trim() || this.item.img;
      else if (path === "uses.on") {
        this.draft = { ...this.draft, uses: raw ? { max: 1, onExhaust: "disable", recharge: { button: true } } : null };
      } else if (path === "uses.recharge.turns.on") {
        this.draft = setPath(this.draft, "uses.recharge.turns", raw ? { every: 3, rule: "own" } : null);
      }
      else if (roleplayEdit(this.draft, path, raw)) this.draft = roleplayEdit(this.draft, path, raw);
      else if (dnaGrantEdit(this.draft, path, raw)) this.draft = dnaGrantEdit(this.draft, path, raw); // ADR 0017 phase 2
      else if (path === "requirement.on") this.draft = { ...this.draft, requirement: raw ? { level: 1 } : null };
      // ADR 0017: a DNA's "Fits in" fields toggle one by one.
      else if (path === "dna.fit") { const cur = this.draft.dna?.fields ?? []; this.draft = { ...this.draft, dna: { fields: cur.includes(raw) ? cur.filter((x) => x !== raw) : [...cur, raw] } }; }
      else if (path.startsWith("art.")) {
        // Art starts from the default transform; a field left empty while typing keeps the old value.
        const n = coerce(raw, "int");
        if (Number.isFinite(n)) this.draft = { ...this.draft, art: { ...ART_DEFAULT, ...(this.draft.art ?? {}), [path.slice(4)]: n } };
      }
      else if (chargeEdit(this.draft, path, raw)) this.draft = chargeEdit(this.draft, path, raw, { resources: resourceChoices?.() ?? [], itemChoices: (env.game.items?.contents ?? []).filter(isBuxaItem).map((i) => ({ value: i.uuid, label: i.name })) });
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

    async _preparePartContext(partId, context, options) {
      const part = await super._preparePartContext(partId, context, options);
      if (partId !== "preview") return part;
      const { game, CONFIG, foundry } = env;
      const item = this.item;
      const actor = item.actor;
      const weight = item.system?.weight?.value ?? item.system?.weight;
      const src = previewSource({ draft: this.draft, name: this.draftName, img: this.draftImg ?? item.img, rewardEdit: this.rewardEdit, evoIndex: this.evoUi?.e ?? 0, mode: this.previewEvo, itemOf: (u) => this.#itemOf(u), L: (k) => game.i18n.localize(k), F: (k, d) => game.i18n.format(k, d) });
      const preview = previewSheetContext({
        draft: src.draft,
        lastValid: src.evolved || this.rewardEdit ? null : this.lastValid,
        name: src.name,
        viewer: this.previewViewer,
        item: {
          img: src.img,
          typeName: game.i18n.localize(CONFIG.Item.typeLabels?.[item.type] ?? item.type),
          native: this.#native(),
          weight: typeof weight === "number" ? weight : null,
          usageFlag: item._source.flags?.[MODULE_ID]?.usage,
          actor: actor ? { abilities: Object.fromEntries(Object.entries(actor.system.abilities ?? {}).map(([k, a]) => [k, { value: a.value, mod: a.mod }])), level: actor.system.details?.level ?? null } : null
        },
        defaults: itemDisplay?.(),
        // The effects this draft attaches show in the preview too (owner 2026-11-12).
        effectInfo: fxInfo.info, attributeLabel: fxInfo.attribute, skillInfo: (uuid) => this.#skillInfo(uuid),
        gmTags: game.settings.get(MODULE_ID, "gmTags") !== false,
        localize: (k) => game.i18n.localize(k),
        format: (k, d) => game.i18n.format(k, d),
        targetLabel: giveLabel
      });
      if (!preview.stale && !src.evolved && !this.rewardEdit) this.lastValid = deepClone(this.draft);
      const sheetHtml = await foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/item-sheet.hbs`, preview.sheet);
      return { ...part, sheetHtml, stale: preview.stale, viewerPlayer: this.previewViewer === "player", previewHidden: this.previewHidden, evo: { ...src, draft: null, now: !src.evolved } };
    }

    #markDirty() {
      const status = this.element.querySelector("[data-bxf-status]");
      if (status && !Object.keys(this.errors).length) status.textContent = env.game.i18n.localize("BUXA.Config.Status.dirty");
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

    /** A "Players see" chip jumps to the Access group. */
    static #gotoAccess() { this.element.querySelector('[data-bxf-tab-group="config"][role=tablist] [data-bxf-tab="access"]')?.click(); }
    /** Board 94: a world item and its Buxa rules (what an evolution turns this one into). */
    #itemOf(uuid) { const i = env.foundry.utils.fromUuidSync?.(uuid); const r = i ? readItemRules(i._source?.flags?.[MODULE_ID]?.item) : null; return r ? { name: i.name, img: i.img, rules: r } : null; }

    static #previewViewer(event, target) { const v = target.dataset.viewer; if (v === "now" || v === "evolved") this.previewEvo = v; else this.previewViewer = v === "gm" ? "gm" : "player"; this.render({ parts: ["preview"] }); }

    static #togglePreview() {
      this.previewHidden = !this.previewHidden;
      const width = this.position.width + (this.previewHidden ? -400 : 400);
      this.setPosition({ width: Math.max(640, width) });
      this.render({ parts: ["body", "preview"] });
    }

    static async #save() {
      this.#rewardDone();
      const problems = validateItemRules({ ...this.draft, schemaVersion: ITEM_RULES_VERSION });
      if (!this.draftName.trim()) problems.push("name: the item needs a name");
      this.errors = errorsByPath(problems);
      if (problems.length) {
        notices.warn(env.game.i18n.format("BUXA.Config.FixProblems", { count: problems.length }));
        return this.render({ parts: ["body", "preview"] });
      }
      const rules = { ...stripForKind(this.draft), schemaVersion: ITEM_RULES_VERSION };
      const oldRules = readItemRules(this.item._source.flags?.[MODULE_ID]?.item);
      const res = await gateway.updateFlag(this.item, "item", () => rules, { context: { action: "item-config" } });
      if (!res.ok) return this.render({ parts: ["body", "preview"] });
      // A world item: its copies follow every rule they did not change themselves (items R63), wherever they are
      // (owner 2026-11-27: inventories, tokens, loot on the map, bags, corpses — the same finder as Save for all).
      if (!this.item.parent && !this.item.pack && env.game.user.isGM && oldRules) {
        const r = await saveForAll({ env, gateway, template: this.item, next: { rules, name: this.draftName, img: this.draftImg || this.item.img }, oldRules, force: false });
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
      const origin = this.item._source.flags?.[MODULE_ID]?.origin;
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
      this.#rewardDone();
      const problems = validateItemRules({ ...this.draft, schemaVersion: ITEM_RULES_VERSION });
      if (!this.draftName.trim()) problems.push("name: the item needs a name");
      this.errors = errorsByPath(problems);
      if (problems.length) {
        notices.warn(env.game.i18n.format("BUXA.Config.FixProblems", { count: problems.length }));
        return this.render({ parts: ["body", "preview"] });
      }
      const L = (k) => env.game.i18n.localize(k);
      const F = (k, d) => env.game.i18n.format(k, d);
      const oldRules = readItemRules(template._source.flags?.[MODULE_ID]?.item);
      const pick = await askSaveForAll(env, { name: this.draftName, where: findCopies(env, template.uuid, oldRules) });
      if (!pick) return;
      const rules = { ...stripForKind(this.draft), schemaVersion: ITEM_RULES_VERSION };
      // The world item first, then every copy (this one included when it is a copy).
      const w = await gateway.updateFlag(template, "item", () => rules, { context: { action: "item-save-for-all" } });
      if (!w.ok) return notices.error(L("BUXA.SaveAll.Failed"));
      const doc = {};
      if (this.draftName !== template.name) doc.name = this.draftName;
      if (this.draftImg && this.draftImg !== template.img) doc.img = this.draftImg;
      if (Object.keys(doc).length) await gateway.update(template, doc);
      const res = await saveForAll({ env, gateway, template, next: { rules, name: this.draftName, img: this.draftImg || template.img }, oldRules, force: pick.force });
      drafts.delete(this.draftKey);
      this.dirty = false;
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
      this.rewardEdit = null; this.errors = {}; this.cleared = true; this.#remember(); this.render({ parts: ["body", "preview"] });
    }
    static #discard() {
      drafts.delete(this.draftKey);
      this.rewardEdit = null;
      this.#resetDraft();
      this.render({ parts: ["body", "preview"] });
    }
  };
  return withManyEdit(BuxaItemConfig, { env, gateway, itemDisplay, saveForAll, drafts });
}
