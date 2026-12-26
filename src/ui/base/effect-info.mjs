import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { effectOf } from "../../core/effects/template.mjs";
import { makeInstance } from "../../core/effects/instances.mjs";
import { buildChipTip } from "../sheets/effects-strip-context.mjs";
import { effectWords } from "./effect-words.mjs";
import { wireItemTooltip } from "./item-tooltip.mjs";

/**
 * Effects attached to an item, as the item sheet and the Configure preview show them (board 19), and the hover card
 * that says what one does (owner 2026-11-12). The same card as an effect chip, without Remove.
 */
export function createEffectInfo(env, { resourceLabel = (id) => id } = {}) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const attribute = (key) => { const a = env.CONFIG.DND5E?.abilities?.[key]; return a ? L(a.label ?? key) : key; };

  /** An attached effect, read from its world item. → { uuid, name, img, rarity, description, effect } | null */
  function info(uuid) {
    const it = uuid ? env.foundry.utils.fromUuidSync(uuid) : null;
    const rules = readItemRules(it?._source?.flags?.[MODULE_ID]?.item);
    const effect = effectOf(rules);
    return effect ? { uuid, name: it.name, img: it.img, rarity: rules.rarity, description: rules.description?.text ?? "", effect } : null;
  }

  /** Hover card for `[data-item-fx]` rows inside root. */
  function wire(root, scope) {
    wireItemTooltip(root, {
      scope, selector: "[data-item-fx]", delay: 250,
      build: async (el) => {
        const t = info(el.dataset.itemFx);
        if (!t) return null;
        const view = buildChipTip("info", makeInstance(t, { via: "info" }), {
          ...effectWords(env), localize: L, format: F, resource: resourceLabel, attribute, field: (f) => L(`BUXA.Fx.Field.${f}`),
          userName: () => "", isGM: env.game.user.isGM === true, canRemove: false, info: true
        });
        return env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/effects/chip-tip.hbs`, view);
      }
    });
  }

  return { info, wire, attribute, words: effectWords(env) };
}
