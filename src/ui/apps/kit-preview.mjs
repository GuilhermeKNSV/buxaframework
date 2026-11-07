import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { RARITIES, rarityColorVar } from "../../core/rarity.mjs";

/**
 * Dev window showing component kit v1 inside Foundry, for the owner to compare with the
 * approved Claude Design cards. Opened from the console: api.openKit().
 */
export function createKitPreviewClass({ api }, BuxaAppMixin) {
  const { HandlebarsApplicationMixin, ApplicationV2 } = api;

  return class BuxaKitPreview extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      id: "bxf-kit-preview",
      classes: ["bxf"],
      window: { title: "BUXA.Kit.Title", resizable: true },
      position: { width: 640, height: 560 }
    };

    static PARTS = { body: { template: `${TEMPLATE_ROOT}/kit-preview.hbs` } };

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      return {
        ...context,
        rarities: RARITIES.map((id, i) => ({ id, color: rarityColorVar(id), qty: i === 1 ? 20 : null })),
        states: ["", "is-hover", "is-valid", "is-invalid", "is-locked"],
        plates: ["common", "rare", "legendary", "secret", "special"].map((id) => ({
          color: rarityColorVar(id),
          labelKey: `BUXA.Kit.Sample.${id}`
        }))
      };
    }
  };
}
