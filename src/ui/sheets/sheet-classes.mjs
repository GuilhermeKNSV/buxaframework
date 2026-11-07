import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { prepareItemSheetContext } from "./item-sheet-context.mjs";

/**
 * Builds the sheet classes from Foundry's application namespace (passed in, so nothing
 * touches Foundry globals at import time). `env` supplies game/CONFIG access for context.
 */
export function createSheetClasses({ api, sheets }, BuxaAppMixin, env, { openItemConfig } = {}) {
  const { HandlebarsApplicationMixin } = api;

  class BuxaActorSheet extends BuxaAppMixin(HandlebarsApplicationMixin(sheets.ActorSheetV2)) {
    static DEFAULT_OPTIONS = { classes: ["bxf", "bxf-sheet"], position: { width: 640, height: 520 } };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/actor-sheet.hbs` } };
  }

  class BuxaItemSheet extends BuxaAppMixin(HandlebarsApplicationMixin(sheets.ItemSheetV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-item-sheet"],
      position: { width: 380, height: 660 },
      window: { resizable: true },
      actions: { bxfConfigure: BuxaItemSheet.#configure }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/item-sheet.hbs` } };

    static #configure() {
      openItemConfig?.(this.document);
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
      const { game, CONFIG } = env;
      const item = this.document;
      const actor = item.actor;
      const abilities = actor
        ? Object.fromEntries(Object.entries(actor.system.abilities ?? {}).map(([k, a]) => [k, { value: a.value, mod: a.mod }]))
        : null;
      const weight = item.system.weight?.value ?? item.system.weight;
      return {
        ...context,
        ...prepareItemSheetContext({
          item: {
            name: item.name,
            img: item.img,
            typeName: game.i18n.localize(CONFIG.Item.typeLabels?.[item.type] ?? item.type),
            weight: typeof weight === "number" ? weight : null,
            flagRules: item._source.flags?.[MODULE_ID]?.item,
            actor: actor ? { abilities, level: actor.system.details?.level ?? null } : null
          },
          isGM: game.user.isGM,
          framedArt: game.settings.get(MODULE_ID, "frameItemImages"),
          showRanges: game.settings.get(MODULE_ID, "showDiceRanges"),
          localize: (key) => game.i18n.localize(key),
          format: (key, data) => game.i18n.format(key, data),
          targetLabel: (target) => targetLabel(target, CONFIG, game)
        })
      };
    }
  }

  return { ActorSheet: BuxaActorSheet, ItemSheet: BuxaItemSheet };
}

function targetLabel(target, CONFIG, game) {
  const field = target.field ? game.i18n.localize(`BUXA.Item.Field.${target.field}`) : "";
  if (target.kind === "attribute") {
    const label = CONFIG.DND5E?.abilities?.[target.key]?.label ?? target.key;
    return `${game.i18n.localize(label)}${field ? ` ${field}` : ""}`;
  }
  return `${target.key}${field ? ` ${field}` : ""}`;
}
