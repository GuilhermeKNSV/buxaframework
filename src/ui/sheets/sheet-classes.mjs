import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { explainUse } from "../base/use-why.mjs";
import { prepareItemSheetContext } from "./item-sheet-context.mjs";
import { createActorSheetClass } from "./actor-sheet.mjs";
import { createFloatingInventory } from "./inventory-float.mjs";
import { createInventoryTab } from "./inventory-tab.mjs";
import { createEffectsStrip } from "./effects-strip.mjs";
import { createNativeGhost } from "../base/native-ghost.mjs";
import { normalizeShape, sizeOf } from "../../core/inventory/geometry.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { readVersioned } from "../../core/versioned.mjs";
import { ITEM_RULES_VERSION, validateItemRules } from "../../core/items/rules.mjs";

/**
 * Builds the sheet classes from Foundry's application namespace (passed in, so nothing
 * touches Foundry globals at import time). `env` supplies game/CONFIG access for context.
 */
export function createSheetClasses(applications, BuxaAppMixin, env, { openItemConfig, itemUse, progression, inventory, equipment = null, registry = null, transfers, gateway, uiState, outside, itemDisplay = null, resourceChoices = null, effects = null, playersRemoveHarmful = () => false } = {}) {
  /** What an item shows (item sheet, inventory tooltip): one place, so both always match (items R98). */
  function itemContextFor(item) {
    const { game, CONFIG } = env;
    const actor = item.actor;
    const abilities = actor
      ? Object.fromEntries(Object.entries(actor.system.abilities ?? {}).map(([k, a]) => [k, { value: a.value, mod: a.mod }]))
      : null;
    const weight = item.system.weight?.value ?? item.system.weight;
    return prepareItemSheetContext({
      item: {
        name: item.name,
        img: item.img,
        typeName: game.i18n.localize(CONFIG.Item.typeLabels?.[item.type] ?? item.type),
        weight: typeof weight === "number" ? weight : null,
        flagRules: item._source.flags?.[MODULE_ID]?.item,
        usageFlag: item._source.flags?.[MODULE_ID]?.usage,
        owned: item.isOwner,
        actor: actor ? { abilities, level: actor.system.details?.level ?? null } : null
      },
      isGM: game.user.isGM,
      defaults: itemDisplay?.(),
      resourceLabel: (id) => resourceChoices?.().find((r) => r.id === id)?.label ?? id,
      materialName: (uuid) => env.foundry.utils.fromUuidSync(uuid)?.name ?? null,
      gmTags: game.settings.get(MODULE_ID, "gmTags") !== false,
      localize: (key) => game.i18n.localize(key),
      format: (key, data) => game.i18n.format(key, data),
      targetLabel: (target) => targetLabel(target, CONFIG, game)
    });
  }

  const { api, sheets } = applications;
  const { HandlebarsApplicationMixin } = api;

  class BuxaItemSheet extends BuxaAppMixin(HandlebarsApplicationMixin(sheets.ItemSheetV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-item-sheet"],
      position: { width: 380, height: 660 },
      window: { resizable: true },
      actions: { bxfConfigure: BuxaItemSheet.#configure, bxfUse: BuxaItemSheet.#use, bxfRecharge: BuxaItemSheet.#recharge }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/item-sheet.hbs` } };

    static #configure() {
      openItemConfig?.(this.document);
    }

    /** Valid rules of this item, or null (damaged/legacy rules are never used). */
    #rules() {
      const read = readVersioned(this.document._source.flags?.[MODULE_ID]?.item, [ITEM_RULES_VERSION]);
      return read.ok && validateItemRules(read.value).length === 0 ? read.value : null;
    }

    #stats() {
      const actor = this.document.actor;
      if (!actor) return null;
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
        button.textContent = env.game.i18n.localize("BUXA.Config.Configure");
        const toggle = frame.querySelector("[data-action=toggleControls]");
        toggle ? toggle.before(button) : frame.querySelector(".window-header")?.append(button);
      }
      return frame;
    }

    _getHeaderControls() {
      const controls = super._getHeaderControls();
      if (env.game.user.isGM && openItemConfig) {
        controls.unshift({ icon: "fa-solid fa-sliders", label: "BUXA.Config.Configure", action: "bxfConfigure" });
      }
      return controls;
    }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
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
      return { img: it.img, shape, ...sizeOf(shape), color: rarityColorVar(rules?.rarity ?? "common") };
    }
  }) : null;
  ghost?.install();
  // Effects strip under the sheet header (M5-6); the inventory uses it to keep Effects out of the grid.
  const fxStrip = effects ? createEffectsStrip({ env, effects, playersRemoveHarmful, enabled: () => env.game.settings.get(MODULE_ID, "effectsStrip") !== false, resourceLabel: (id) => resourceChoices?.().find((r) => r.id === id)?.label ?? id }) : null;
  const invTab = inventory ? createInventoryTab({ fxStrip, inventory, equipment, itemUse, transfers, env, outside, ghost, gateway, itemContextFor, plainDefault: () => itemDisplay?.()?.item?.plainIcon === true }) : null;
  // Pop-out inventory windows (owner 2026-11-09).
  const floating = registry ? createFloatingInventory(applications, BuxaAppMixin, { env, registry, invTab }) : null;
  if (floating) invTab?.setFloating(floating);
  const ActorSheet = createActorSheetClass(applications, BuxaAppMixin, { progression, gateway, uiState, invTab, fxStrip, env });
  return { ActorSheet, ItemSheet: BuxaItemSheet, floating };
}

function targetLabel(target, CONFIG, game) {
  const field = target.field ? game.i18n.localize(`BUXA.Item.Field.${target.field}`) : "";
  if (target.kind === "attribute") {
    const label = CONFIG.DND5E?.abilities?.[target.key]?.label ?? target.key;
    return `${game.i18n.localize(label)}${field ? ` ${field}` : ""}`;
  }
  return `${target.key}${field ? ` ${field}` : ""}`;
}
