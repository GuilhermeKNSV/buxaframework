import { readPlayedRules, playedRulesOf } from "../../core/items/played.mjs";
import { groupsOf } from "../../core/items/groups.mjs";
import { wireActorRowDrops } from "./actor-row-drop.mjs";
import { diceStatsOf, formulaWords } from "../base/formula-context.mjs";
import { createBagWindows } from "./bag-window.mjs";
import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { readLoadout, skillFacts, skillUseBlock, isSkillKind } from "../../core/skills/skills.mjs";
import { explainUse } from "../base/use-why.mjs";
import { prepareItemSheetContext } from "./item-sheet-context.mjs";
import { createActorSheetClass } from "./actor-sheet.mjs";
import { createLooksWindowClass } from "../apps/looks-window.mjs";
import { setupTokenStamps } from "../tokens/token-setup.mjs";
import { createShowcaseConfigClass } from "../apps/showcase-config.mjs";
import { createFloatingInventory } from "./inventory-float.mjs";
import { createInventoryTab } from "./inventory-tab.mjs";
import { createEffectsStrip } from "./effects-strip.mjs";
import { createEffectSheets, EFFECT_SHEET_TEMPLATE } from "../apps/effect-sheet.mjs";
import { createNativeGhost } from "../base/native-ghost.mjs";
import { normalizeShape, sizeOf } from "../../core/inventory/geometry.mjs";
import { rarityColorVar, cleanRarity } from "../../core/rarity.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { createEffectInfo } from "../base/effect-info.mjs";
import { createDropTable } from "./drop-table.mjs";
import { itemLookups } from "./item-lookups.mjs";
import { installShowItem } from "../chat/show-item.mjs";
import { createCorpseWindows } from "./corpse-window.mjs";
import { createSkillsPanel } from "../skills/skills-panel.mjs";
import { giveLabel } from "../base/gives.mjs";
import { wireItemTooltip } from "../base/item-tooltip.mjs";
import { evolutionContext, wireEvolutionSheet } from "./evolution-sheet.mjs";
import { buildTooltipContext } from "./item-tooltip-context.mjs";
import { setItemInfo } from "../base/item-info.mjs";
import { roleplayImage, roleplayJournal, roleplayTitle } from "../../core/items/roleplay.mjs";
import { fitWindowToPicture, wireZoom, syncZoomBar } from "../roleplay/picture-view.mjs";
import { createTableShow } from "../roleplay/table-show.mjs";

/**
 * Builds the sheet classes from Foundry's application namespace (passed in, so nothing
 * touches Foundry globals at import time). `env` supplies game/CONFIG access for context.
 */
import { createDnaTab } from "../dna/dna-tab.mjs";
import { setupDna } from "../dna/dna-setup.mjs"; import { setupDnaSpecial } from "../dna/dna-special.mjs";
import { setupForms } from "../forms/forms-setup.mjs"; import { setupLookAuto } from "../looks/look-auto.mjs";
import { setupUseLimits } from "../items/use-limits-setup.mjs"; import { setupItemSpecial } from "../items/special-setup.mjs"; import { setupSkillSpecial } from "../items/skill-setup.mjs"; import { defaultItemRules } from "../../core/items/rules.mjs";
import { createSceneAreas } from "../scene/scene-areas.mjs";
import { setupStage } from "../roleplay/stage-setup.mjs";
import { setupButtons } from "../scene/buttons-setup.mjs"; import { setupShopWindow } from "../shop/shop-window.mjs"; import { setupHiddenRolls } from "../chat/hidden-rolls.mjs";
import { setupJournal } from "../journal/journal-setup.mjs";
import { createWallet } from "../economy/wallet.mjs";
import { createSelectDrops } from "../base/select-drop.mjs";
import { createActionsTab } from "./actions-tab.mjs";
import { setupUsedIn } from "../base/used-in.mjs";
import { createUseItemRule } from "../apps/use-item.mjs";
import { summonBodyOf } from "../summons/summon-rule.mjs";
import { setupSummons } from "../summons/summons-setup.mjs";
import { createCompanions } from "../summons/companions.mjs";
import { createSummonConfigClass } from "../summons/summon-config.mjs";
import { notices } from "../base/notices.mjs";
import { createDnaSettingsClass } from "../dna/dna-settings.mjs";
import { addCanvasDropGuard } from "../../services/canvas-drops.mjs";
export function createSheetClasses(applications, BuxaAppMixin, env, { loot = null, openSlots = null, createSummonPictures = null, openItemConfig, itemUse, progression, inventory, equipment = null, registry = null, transfers, gateway, uiState, outside, itemDisplay = null, resourceChoices = null, effects = null, effectsUi = null, playersRemoveHarmful = () => false, bagAccess = null, myActor = () => null, npc = null, kill = null, looks = null, skills = null, skillsForget = null, pickMusic = null, tracks = null, treesTab = null, authority = null, follow = null } = {}) {
  // Set below, once the strip exists; the item sheet draws an Effect as an effect sheet (M5-7, board 16).
  let effectSheets = null;
  let itemSpecial = null;
  const fxInfo = createEffectInfo(env, { resourceLabel: (id) => resourceChoices?.().find((r) => r.id === id)?.label ?? id });
  /** A skill as the item card shows it (board 57 A). */
  function skillInfo(uuid) {
    const doc = env.foundry.utils.fromUuidSync?.(uuid);
    if (!doc) return null;
    if (doc.pack && !doc.flags && !doc._source?.flags) return { name: doc.name, img: doc.img, kind: "magic", rarity: "common", moves: [] };
    const rules = doc._source?.flags?.[MODULE_ID]?.item ?? doc.flags?.[MODULE_ID]?.item;
    return { name: doc.name, img: doc.img, kind: rules?.kind ?? null, rarity: cleanRarity(rules?.rarity, "common"), moves: Array.isArray(rules?.moves) ? rules.moves : [], summonBody: summonBodyOf(doc) };
  }

  /** What an item shows (item sheet, inventory tooltip): one place, so both always match (items R98). */
  // asPlayer: what a player would see (Show item saves this view in the chat message, owner 2026-12-05).
  function itemContextFor(item, { asPlayer = false, real = false } = {}) {
    const { game, CONFIG } = env;
    const actor = item.actor;
    // ADR 0018: dnd5e abilities plus Buxa attributes and the formula scope (one source with item use).
    const dice = actor ? diceStatsOf(actor) : null;
    const abilities = actor
      ? dice?.attributes ?? Object.fromEntries(Object.entries(actor.system.abilities ?? {}).map(([k, a]) => [k, { value: a.value, mod: a.mod }]))
      : null;
    const weight = item.system.weight?.value ?? item.system.weight;
    // Board 68 C: an item that needs stacks its user does not have is locked, and says why.
    const need = itemUse?.stackCheck?.(item, readPlayedRules(item._source.flags?.[MODULE_ID])) ?? { ok: true };
    const played = readPlayedRules(item._source.flags?.[MODULE_ID]);
    const special = itemSpecial?.view(item, played) ?? null;
    // Unidentified: a player reads "???" and nothing else (it can still be used).
    const veiled = special?.veiled === true && !real && (asPlayer || !game.user.isGM);
    const ctx = prepareItemSheetContext({
      special: veiled ? null : special,
      usedElsewhere: itemUse?.usedElsewhere?.(item) === true, formulaWords,
      item: {
        name: `${item.name}${special?.suffix ?? ""}`,
        img: item.img,
        typeName: game.i18n.localize(CONFIG.Item.typeLabels?.[item.type] ?? item.type),
        native: { type: item.type, subtype: item._source?.system?.type?.value },
        // Board 59: given by a skill tree node ("Mage · Iron Will").
        grantedBy: (() => { const g = item._source.flags?.[MODULE_ID]?.granted; const t = g ? game.journal?.get(g.tree)?._source?.flags?.[MODULE_ID]?.tree : null; return t ? [t.name, t.nodes?.[g.node]?.label].filter(Boolean).join(" · ") : null; })(),
        weight: typeof weight === "number" ? weight : null,
        quantity: item._source?.system?.quantity ?? 1,
        flagRules: veiled ? { ...defaultItemRules(), kind: played.kind ?? "item", rarity: played.rarity, typeLabel: played.typeLabel ?? "", description: { mode: "standard", text: "???" } } : played ?? item._source.flags?.[MODULE_ID]?.item,
        usageFlag: item._source.flags?.[MODULE_ID]?.usage,
        liveUses: actor && played?.uses?.maxPlus ? itemUse?.rulesNow?.(item, played)?.uses ?? null : null,
        owned: item.isOwner,
        actor: actor ? { abilities, formula: dice?.formula ?? null, level: progression?.playedLevel?.(actor) ?? null } : null
      },
      isGM: asPlayer ? false : game.user.isGM,
      defaults: itemDisplay?.(),
      resourceLabel: (id) => resourceChoices?.().find((r) => r.id === id)?.label ?? id,
      materialName: (uuid) => env.foundry.utils.fromUuidSync(uuid)?.name ?? null,
      skillInfo,
      ...itemLookups(env),
      // An attached effect, read from its world item (board 19).
      effectInfo: fxInfo.info,
      attributeLabel: fxInfo.attribute,
      gmTags: game.settings.get(MODULE_ID, "gmTags") !== false,
      localize: (key) => game.i18n.localize(key),
      format: (key, data) => game.i18n.format(key, data),
      targetLabel: (target) => targetLabel(target)
    });
    if (veiled) ctx.actions = itemContextFor(item, { asPlayer, real: true }).actions;
    if (!need.ok && ctx.actions?.show) {
      const name = env.foundry.utils.fromUuidSync?.(need.row.uuid)?.name ?? "?";
      ctx.actions = { ...ctx.actions, canUse: false, why: game.i18n.format(`BUXA.ItemStacks.Why.${need.row.cmp}`, { n: need.row.n, name }) };
    }
    // Board 70: the Evolutions section (this viewer's view).
    const evo = asPlayer ? null : evolutionContext(env, item);
    ctx.evolutions = evo?.view ?? null;
    ctx.evoTab = evo?.tab ?? null;
    return ctx;
  }

  const { api, sheets } = applications;
  const { HandlebarsApplicationMixin } = api;
  // Board 73 A: an item with a Roleplay picture shows the picture instead of its card; "Show to the table" shares it.
  const tableShow = createTableShow(applications, BuxaAppMixin, { env });
  const RP_TEMPLATE = `${TEMPLATE_ROOT}/roleplay/picture.hbs`;

  class BuxaItemSheet extends BuxaAppMixin(HandlebarsApplicationMixin(sheets.ItemSheetV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-item-sheet"],
      // As tall as the item needs (owner 2026-11-12: no empty space under the card); the style sheet caps it at the
      // screen height and the card scrolls beyond that.
      position: { width: 380, height: "auto" },
      window: { resizable: true },
      actions: { bxfConfigure: BuxaItemSheet.#configure, bxfUse: BuxaItemSheet.#use, bxfUseRoll: BuxaItemSheet.#useRoll, bxfRecharge: BuxaItemSheet.#recharge,
        bxfFlip: BuxaItemSheet.#flip, bxfShowTable: BuxaItemSheet.#showTable, bxfZoomIn: BuxaItemSheet.#zoomIn, bxfZoomOut: BuxaItemSheet.#zoomOut, bxfZoomFit: BuxaItemSheet.#zoomFit }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/item-sheet.hbs` } };

    /** Board 96: an item linked to a journal (a book, a photograph, a map) opens that journal instead of its card. */
    render(options, _options) {
      const uuid = this.#fx ? null : roleplayJournal(this.#rules());
      if (uuid && !this.bxfCard) { journal.openFromItem(this.document, uuid); return Promise.resolve(this); }
      this.bxfShownAt = Date.now();
      return super.render(options, _options);
    }

    /** An item of kind Effect shows the effect sheet and is edited in the effect editor. */
    get #fx() { return effectSheets?.isEffectItem(this.document) === true; }

    static #configure(event) {
      // Owner 2026-12-12: a quick double-click on an item (or clicking it again) landed on Configure of the sheet it
      // just opened. Only a single, deliberate click opens the configuration.
      if (event?.detail > 1 || Date.now() - (this.bxfShownAt ?? 0) < 600) return;
      if (this.#fx) return effectSheets.editItem(this.document);
      openItemConfig?.(this.document);
    }

    _configureRenderParts(options) {
      const parts = super._configureRenderParts(options);
      if (this.#fx) parts.body.template = EFFECT_SHEET_TEMPLATE;
      else if (this.#showPicture) parts.body.template = RP_TEMPLATE;
      return parts;
    }

    /** The Roleplay picture (board 73 A), or null. Not for an effect. */
    get #picture() { return this.#fx ? null : roleplayImage(this.#rules()); }
    /** Picture or card: the picture unless someone allowed flipped to the card. */
    get #showPicture() { return Boolean(this.#picture) && !this.bxfCard; }
    get #canFlip() { return env.game.user.isGM || this.#picture?.card === true; }
    get title() {
      const img = this.#showPicture ? this.#picture : null;
      return img ? roleplayTitle(img, this.document.name) : super.title;
    }

    static #flip() {
      if (!this.#picture || (!this.bxfCard && !this.#canFlip)) return;
      this.bxfCard = !this.bxfCard;
      this.render({ force: true });
    }
    static #showTable() {
      const img = this.#picture;
      if (!img?.table || !(env.game.user.isGM || this.document.isOwner)) return;
      tableShow.show(this.document, img, roleplayTitle(img, this.document.name));
    }
    static #zoomIn() { this.bxfZoomer?.step(1); }
    static #zoomOut() { this.bxfZoomer?.step(-1); }
    static #zoomFit() { this.bxfZoomer?.reset(); }

    async _onRender(context, options) {
      await super._onRender(context, options);
      this.element.classList.toggle("bxf-fx-sheet", this.#fx);
      const img = this.#showPicture ? this.#picture : null;
      this.element.classList.toggle("bxf-rp-sheet", Boolean(img));
      if (this.window?.title) this.window.title.innerText = this.title;
      syncZoomBar(this, img?.zoom === true, (k) => env.game.i18n.localize(k));
      this.#syncBackButton();
      this.bxfZoomer?.paint();
      // The window takes the picture's shape once (and again after a flip); the card goes back to its own width.
      const sized = img ? `p:${img.src}:${img.size}` : "card";
      if (this.bxfSized !== sized) {
        const first = this.bxfSized === undefined;
        this.bxfSized = sized;
        if (img) fitWindowToPicture(this, img.size);
        else if (!first) this.setPosition({ width: 380, height: "auto" });
      }
    }

    /** On the card of an item that has a picture: a "Picture" button in the window bar flips back. */
    #syncBackButton() {
      const header = this.element.querySelector(".window-header");
      header?.querySelector(".bxf-rp-back")?.remove();
      if (!header || !this.#picture || this.#showPicture) return;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "header-control bxf-rp-back";
      b.dataset.action = "bxfFlip";
      b.innerHTML = `<i class="fa-solid fa-image" inert></i>${env.foundry.utils.escapeHTML(env.game.i18n.localize("BUXA.Rp.Picture"))}`;
      (header.querySelector(".bxf-configure-btn") ?? header.querySelector("[data-action=toggleControls]"))?.before(b);
    }

    /** Hovering an attached effect says what it does (owner 2026-11-12). */
    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      fxInfo.wire(this.element, this.bxfScope);
      this.bxfZoomer = wireZoom(this, this.bxfScope);
      wireEvolutionSheet(env, this);
      // Board 69 (F3): a taught move's icon opens the same Buxa hover card as items in the inventory.
      wireItemTooltip(this.element, { scope: this.bxfScope, selector: "[data-item-move]", delay: 250, build: async (el) => {
        const move = foundry.utils.fromUuidSync(el.dataset.itemMove);
        if (!move) return null;
        const ctx = itemContextFor(move);
        const data = buildTooltipContext(ctx, { rarityLabel: game.i18n.localize(`BUXA.Rarity.${ctx.view.rarity}`), localize: (k) => game.i18n.localize(k), format: (k, d) => game.i18n.format(k, d) });
        return foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/item-tooltip.hbs`, data);
      } });
    }

    /** Valid rules of this item, or null (damaged/legacy rules are never used). */
    #rules() {
      // Board 70: the item as it plays (its unlocked evolutions included).
      return readPlayedRules(this.document._source.flags?.[MODULE_ID]);
    }

    #stats() {
      const actor = this.document.actor;
      if (!actor) return null;
      const dice = diceStatsOf(actor);
      if (dice) return dice;
      const attributes = Object.fromEntries(Object.entries(actor.system.abilities ?? {}).map(([k, a]) => [k, { value: a.value, mod: a.mod }]));
      return { attributes, proficiencies: {} };
    }

    #explain(res) {
      explainUse(res, (k) => env.game.i18n.localize(k));
    }

    static async #use() {
      const rules = this.#rules();
      if (!rules || !itemUse) return;
      this.#explain(await itemUse.use(this.document, rules, { stats: this.#stats() }));
    }

    /** Owner 2026-12-05: a click on one roll line uses the item with that roll only. */
  static async #useRoll(_event, target) {
    const rules = this.#rules();
    const roll = Number(target?.dataset?.roll);
    if (!rules || !itemUse || !Number.isInteger(roll)) return;
    this.#explain(await itemUse.use(this.document, rules, { stats: this.#stats(), roll }));
  }

  static async #recharge() {
      const rules = this.#rules();
      if (!rules || !itemUse) return;
      this.#explain(await itemUse.recharge(this.document, rules));
    }

    /** GM only: a visible Configure button in the title bar (and the same entry in the ⋮ menu). */
    async _renderFrame(options) {
      const frame = await super._renderFrame(options);
      if (env.game.user.isGM && openItemConfig) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "header-control bxf-configure-btn";
        button.dataset.action = "bxfConfigure";
        button.textContent = env.game.i18n.localize(this.#fx ? "BUXA.FxSheet.Edit" : "BUXA.Config.Configure");
        const toggle = frame.querySelector("[data-action=toggleControls]");
        toggle ? toggle.before(button) : frame.querySelector(".window-header")?.append(button);
      }
      return frame;
    }

    _getHeaderControls() {
      // Owner 2026-12-05: a player cannot switch to another sheet (the system's one skips Buxa's rules).
      const controls = super._getHeaderControls().filter((c) => env.game.user.isGM || c.action !== "configureSheet");
      if (env.game.user.isGM && openItemConfig) {
        controls.unshift({ icon: "fa-solid fa-sliders", label: this.#fx ? "BUXA.FxSheet.Edit" : "BUXA.Config.Configure", action: "bxfConfigure" });
      }
      return controls;
    }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      if (this.#fx) return { ...context, fxs: effectSheets.viewForItem(this.document) };
      const img = this.#showPicture ? this.#picture : null;
      if (img) {
        const L = (k) => env.game.i18n.localize(k);
        const canShow = img.table && (env.game.user.isGM || this.document.isOwner);
        return { ...context, src: img.src, alt: this.document.name, fit: img.fit, zoom: img.zoom, hint: L("BUXA.Rp.ZoomHint"),
          canShow, canFlip: this.#canFlip, tools: canShow || this.#canFlip, showLabel: L("BUXA.Rp.ShowTable"), flipLabel: L("BUXA.Rp.Item") };
      }
      return { ...context, ...itemContextFor(this.document) };
    }
  }

  const ghost = inventory ? createNativeGhost({
    env,
    enabled: () => env.game.settings.get(MODULE_ID, "dragGhost") !== false,
    describe: (uuid) => {
      const it = env.foundry.utils.fromUuidSync(uuid);
      if (!it?.img) return null;
      const rules = readItemRules(it.flags?.[MODULE_ID]?.item);
      const shape = normalizeShape(rules?.shape);
      return { img: it.img, shape, ...sizeOf(shape), color: rarityColorVar(cleanRarity(rules?.rarity, "common")) };
    }
  }) : null;
  ghost?.install();
  // Effects strip under the sheet header (M5-6); the inventory uses it to keep Effects out of the grid.
  const resourceLabel = (id) => resourceChoices?.().find((r) => r.id === id)?.label ?? id;
  const fxSetting = (key) => env.game.settings.get(MODULE_ID, key);
  const fxStrip = effects ? createEffectsStrip({
    env, effects, playersRemoveHarmful, resourceLabel,
    // Rule 10: each user chooses how effects show (board 15: Automatic / Cards / Strip / Both / Off; side; size).
    settings: () => ({ show: fxSetting("effectsShow"), side: fxSetting("effectsCardsSide"), size: fxSetting("effectsCardsSize") }),
    openSheet: (actor, id) => effectSheets?.open(actor, id)
  }) : null;
  effectSheets = effects ? createEffectSheets(applications, BuxaAppMixin, {
    env, effects, resourceLabel, allowed: (actor, instance) => fxStrip.allowed(actor, instance), openEditor: (uuid) => effectsUi?.openEditor(uuid)
  }) : null;
  // NPC drop tables (M10-3, board 37): a sheet item dropped on the box is copied in.
  const dropTable = kill ? createDropTable({ env, kill }) : null;
  if (dropTable) outside = { ...outside, drops: (sheet, drop) => dropTable.dropFromSheet(sheet, drop) };
  const skillsPanel = skills ? createSkillsPanel({ env, skills, forget: skillsForget }) : null;
  // Board 67: Pin to GM Shortcut also from the Skills panel (hud-setup adds the menu through invTab.setExtraMenu).
  const invTabOf = (t) => (t && skillsPanel ? { ...t, setExtraMenu: (m) => { t.setExtraMenu(m); if (m.skills) skillsPanel.setExtraMenu(m); } } : t);
  const invTab = inventory ? invTabOf(createInventoryTab({ skillDrop: skillsPanel ? (sheet, item) => skillsPanel.dropNative(sheet, item) : null, fxStrip, inventory, equipment, itemUse, transfers, env, outside, ghost, gateway, itemContextFor, plainDefault: () => itemDisplay?.()?.item?.plainIcon === true })) : null;
  // Pop-out inventory windows (owner 2026-11-09).
  const floating = registry ? createFloatingInventory(applications, BuxaAppMixin, { env, registry, invTab }) : null;
  if (floating) invTab?.setFloating(floating);
  // Bag windows (M6, board 26): a carried bag popped out, a bag on the scene.
  const bagWindows = registry && invTab && bagAccess ? createBagWindows(applications, BuxaAppMixin, { env, registry, invTab, inventory, bagAccess, equipment, myActor }) : null;
  if (bagWindows) invTab.setBagWindows(bagWindows);
  // Board 43: the Looks window (the gold button on the portrait).
  // Config showcase (owner 2026-11-14): placing the boss showcase picture, opened from the Looks window.
  const ShowcaseConfig = looks ? createShowcaseConfigClass(applications, BuxaAppMixin, { env, looks, pickMusic }) : null;
  // Owner 2026-12-12: the token stamper (Character images, Looks; sheet portrait without the ring).
  const tokenStamps = looks && registry && authority ? setupTokenStamps({ env, gateway, authority, registry, BuxaAppMixin, looks }) : null;
  const LooksWindow = looks ? createLooksWindowClass(applications, BuxaAppMixin, { env, looks, tokenStamps, progression, tracks, openShowcase: (a, id) => ShowcaseConfig.open(a, id) }) : null;
  // ADR 0017 / board 86: the DNA tab and the DNA header fields.
  const dnaTab = registry ? createDnaTab({ env, gateway, registry, cardHtml: (item) => cardHtml(item), levelOf: (a) => progression?.playedLevel?.(a) ?? 0 }) : null;
  if (dnaTab) { invTab?.setDnaDrop?.((sheet, item) => dnaTab.drop(sheet, item)); addCanvasDropGuard((data) => dnaTab.canvasDrop(data)); }
  const DnaSettings = dnaTab ? createDnaSettingsClass(applications, BuxaAppMixin, { env, registry, dnaTab }) : null;
  // ADR 0017 phase 2: items and skills give, lend and evolve DNA.
  if (registry && itemUse) setupDna({ env, gateway, registry, itemUse });
  if (itemUse && progression) setupDnaSpecial({ env, gateway, itemUse, progression });
  // Board 95: forms (a skill type that switches a state on).
  const forms = itemUse && progression ? setupForms({ env, gateway, itemUse, progression, effects, skills, looks }) : null;
  if (forms) invTab?.setExtraMenu?.(forms.menu);
  if (looks && progression) setupLookAuto({ env, looks, progression });
  // Owner 2026-12-22: cooldowns, combat only, level, a resource share, silences.
  const limits = itemUse && progression ? setupUseLimits({ env, gateway, itemUse, progression, effects, forms }) : null;
  // Owner 2026-12-22: sets, wear, sockets, upgrades, curses, ammo… (core/options, services/item-live).
  itemSpecial = itemUse && progression && inventory && authority && loot ? setupItemSpecial({ env, gateway, authority, itemUse, progression, inventory, equipment, loot }) : null;
  if (itemSpecial) { invTab?.setExtraMenu?.(itemSpecial.menu); setupSkillSpecial({ env, gateway, itemUse, progression, items: itemSpecial.live, limits, follow }); }
  // Board 98: the Zones tool, roleplay zones (nothing used inside) and forbidden zones.
  const areas = createSceneAreas({ env, gateway, L: (k) => env.game.i18n.localize(k), F: (k, d) => env.game.i18n.format(k, d), notify: { warn: (t) => notices.warn(t), info: (t) => notices.info(t) } });
  areas.mount();
  // Board 103: roleplay zones get visual-novel scenes (set up per zone, shown live by the GM).
  const stage = setupStage({ env, gateway, applications, BuxaAppMixin, kindOf: areas.kindOf });
  areas.setStage(stage);
  // Board 100: currency balances, Exchange, and Convert on coin items.
  const wallet = createWallet({ env, gateway });
  // Owner 2026-11-29: an item or skill that needs (and may use up) another item to be used.
  const useItemRule = createUseItemRule({ env });
  itemUse?.addGroupGate?.((item, rules, group) => useItemRule.gate(item, group));
  // A magic skill is used only while it (or its branch) is equipped, from every path, not just the hotbar.
  itemUse?.addUseGate?.((item, rules) => (item?.actor ? skillUseBlock({ ...skillFacts(item.id, item._source?.flags?.[MODULE_ID]), kind: rules?.kind, npc: item.actor.type === "npc" }, readLoadout(item.actor._source?.flags?.[MODULE_ID]?.skills)) : null), { look: true });
  itemUse?.addAfterUse?.((item, rules, group) => useItemRule.after(item, group));
  // Owner 2026-11-29: dragging a document onto any Buxa picker list picks it.
  createSelectDrops({ env }).install();
  // Board 101: "Used in N" in the item, skill, summon and journal headers (GM).
  setupUsedIn({ env });
  // Board 100: Summons (calling, keeping, auras) and the GM-only Summon settings window.
  const summons = itemUse && progression ? setupSummons({ env, authority, itemUse, progression, effects, createMap: createSummonPictures }) : null;
  const SummonConfig = createSummonConfigClass(applications, BuxaAppMixin, { env, gateway, progression, openItemConfig });
  // Board 126 A: the Journal tab and page (and the sheet that opens it).
  invTab?.setExtraMenu?.(wallet.menu);
  const journal = setupJournal({ env, gateway, authority });
  const shops = loot?.buttonShop ? setupShopWindow({ env, service: loot.buttonShop, myActor, getEconomy: () => registry.get("economy"), infoHtml: (item) => cardHtml(item), applications, BuxaAppMixin }) : null; // Board 123
  const buttons = setupButtons({ shops, env, gateway, registry, loot, bagWindows, myActor, openJournal: (id) => journal.open(id) }); // Board 105: map buttons
  itemUse?.addUseGate?.((item) => areas.gate(item), { look: true });
  // Board 110 A: NPC actions (the Actions tab, "Show in actions" on inventory items; the token card lists them too).
  const actionsTab = itemUse ? createActionsTab({ env, itemUse, progression, openItemConfig }) : null;
  if (actionsTab) invTab?.setExtraMenu?.(actionsTab.invMenu);
  wireActorRowDrops({ env, invTab, actionsTab, skillsPanel, fxStrip, played: (it) => { const r = playedRulesOf(it); return !!r && (isSkillKind(r.kind) || groupsOf(r).length > 0); } });
  const companions = progression && gateway ? createCompanions({ env, authority, progression, gateway, summons }) : null;
  companions?.register();
  const ActorSheet = createActorSheetClass(applications, BuxaAppMixin, { inventory, openSlots, companions, actionsTab, progression, gateway, uiState, invTab, fxStrip, forms, areas, wallet, openSummonConfig: (a) => SummonConfig.open(a), env, npc, dropTable, skillsPanel, treesTab, dnaTab, openDna: DnaSettings ? (a) => DnaSettings.open(a) : null, openLooks: LooksWindow ? (a) => LooksWindow.open(a) : null,
    tokenStamps, showcase: looks && ShowcaseConfig ? { read: (a) => looks.readShowcase(a), set: (a, p) => looks.setShowcase(a, p), config: (a) => ShowcaseConfig.open(a) } : null });
  // NPCs get the same sheet as their default (spec sheets R2, R16: one sheet, two presentations).
  class NpcSheet extends ActorSheet {
    // Owner 2026-12-05: a player opens an NPC / mob / boss sheet only if they own it (a summon), unless the GM allows
    // Limited / Observer players too (Buxa settings → Player defaults).
    get isVisible() {
      if (env.game.user?.isGM) return true;
      return this.document.testUserPermission(env.game.user, env.game.settings.get(MODULE_ID, "playersNpcSheets") === true ? this.options.viewPermission : "OWNER");
    }
  }
  // Corpse windows (M10-3, board 37): what is left on a dead NPC, taken through the GM.
  const corpse = kill ? createCorpseWindows(applications, BuxaAppMixin, { env, kill, myActor }) : null;
  installShowItem({ env, contextOf: itemContextFor, template: `${TEMPLATE_ROOT}/item-sheet.hbs` });
  // Owner 2026-12-12: the same hover card for a tree node that has no lore of its own.
  setItemInfo(async (uuid) => {
    const item = env.foundry.utils.fromUuidSync(uuid);
    if (!item || item.documentName !== "Item") return null;
    const ctx = itemContextFor(item, { asPlayer: !env.game.user.isGM });
    const data = buildTooltipContext(ctx, { rarityLabel: env.game.i18n.localize(`BUXA.Rarity.${ctx.view.rarity}`), localize: (k) => env.game.i18n.localize(k), format: (k, d) => env.game.i18n.format(k, d) });
    return env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/item-tooltip.hbs`, data);
  });
  /** The Buxa hover card of any item, saved or not (the AI Bridge add-on previews items before they exist). */
  async function cardHtml(item) {
    const L = (k) => env.game.i18n.localize(k);
    const ctx = itemContextFor(item);
    const data = buildTooltipContext(ctx, { quantity: item._source?.system?.quantity ?? 1, rarityLabel: L(`BUXA.Rarity.${ctx.view.rarity}`), localize: L, format: (k, d) => env.game.i18n.format(k, d) });
    return env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/item-tooltip.hbs`, data);
  }
  return { limits, companions, tokenStamps, actionsTab, stage, buttons, zonesPage: areas.page, hideRolls: registry ? setupHiddenRolls({ env, registry }) : null, summons, journal, JournalSheet: journal.JournalSheet, cardHtml, tableShow, ActorSheet, NpcSheet, ItemSheet: BuxaItemSheet, floating, bagWindows, corpse, invTab, openLooks: LooksWindow ? (a) => LooksWindow.open(a) : null };
}

/** What an increase targets, named from the give catalog (board 65); the raw key when the world lost it. */
function targetLabel(target) {
  return giveLabel(target);
}
