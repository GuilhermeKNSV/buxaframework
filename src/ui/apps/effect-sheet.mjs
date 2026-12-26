import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { effectOf } from "../../core/effects/template.mjs";
import { effectWords } from "../base/effect-words.mjs";
import { installEffectTip } from "../tokens/effect-tip.mjs";
import { buildEffectSheetView, effectUsedBy, mayOpen } from "./effect-sheet-context.mjs";

export const EFFECT_SHEET_TEMPLATE = `${TEMPLATE_ROOT}/effects/sheet.hbs`;

/**
 * The effect sheet (M5-7; spec effects R31, R38, R43; design m5/EffectSheet): a read-only card.
 * Two ways in, one template:
 * - an effect running on a character (click a chip or a card): its own small window, with the Active block;
 * - the Effect itself (an item of kind Effect opened from the Items sidebar or a compendium): the Buxa item sheet
 *   draws this card instead of the item layout (`viewForItem`), so nothing has to be picked under "Sheet".
 * deps: { env, effects: { list, remove }, allowed(actor, instance) → may this user remove it, resourceLabel(id),
 *         openEditor(uuid) (GM: the effect editor, board 11) }
 */
export function createEffectSheets({ api }, BuxaAppMixin, { env, effects, allowed, resourceLabel, openEditor }) {
  const { ApplicationV2, HandlebarsApplicationMixin } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const isGM = () => env.game.user.isGM === true;
  const attribute = (key) => { const a = env.CONFIG.DND5E?.abilities?.[key]; return a ? L(a.label ?? key) : key; };
  const viewOptions = (canEdit) => ({
    ...effectWords(env), isGM: isGM(), canEdit, localize: L, format: F, resource: resourceLabel, attribute,
    field: (f) => L(`BUXA.Fx.Field.${f}`), userName: (id) => env.game.users.get(id)?.name ?? ""
  });
  const rulesOf = (item) => readItemRules(item?._source?.flags?.[MODULE_ID]?.item);
  const isEffectItem = (item) => effectOf(rulesOf(item)) !== null;
  /** The world Effect a running effect came from, when it still exists. */
  const templateOf = (uuid) => { const item = uuid ? env.foundry.utils.fromUuidSync(uuid) : null; return item && isEffectItem(item) ? item : null; };
  const find = (actor, id) => effects.list(actor).find((c) => c.id === id) ?? null;

  function viewForItem(item) {
    const rules = rulesOf(item);
    const effect = effectOf(rules);
    if (!effect) return null;
    const usedBy = isGM() ? effectUsedBy(item.uuid, env.game.items.contents.map((it) => ({ name: it.name, rules: rulesOf(it) })), { localize: L, format: F }) : null;
    return buildEffectSheetView({ name: item.name, img: item.img, rarity: rules.rarity, description: rules.description?.text ?? "", effect, active: null, usedBy }, viewOptions(isGM()));
  }

  function viewForInstance(actor, id, turns = null) {
    const c = find(actor, id);
    if (!c) return null;
    const i = turns === null ? c.instance : { ...c.instance, remaining: Math.max(1, turns) };
    return buildEffectSheetView({
      name: i.name, img: i.img, rarity: i.rarity, description: i.description, effect: i.effect,
      active: { id, instance: i, actorName: actor.name, canRemove: allowed(actor, i) }, usedBy: null
    }, viewOptions(isGM() && templateOf(i.template) !== null));
  }

  installEffectTip({ env, template: EFFECT_SHEET_TEMPLATE, viewOf: viewForInstance });

  const open = new Map();
  const keyOf = (actor, id) => `${actor.uuid}:${id}`;

  class EffectSheet extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-fx-sheet"],
      window: { resizable: true },
      // As tall as what it says (board 16); the style sheet caps it and the content scrolls beyond that.
      position: { width: 380, height: "auto" },
      actions: { bxfFxRemove: EffectSheet.#remove, bxfFxEdit: EffectSheet.#edit }
    };
    static PARTS = { body: { template: EFFECT_SHEET_TEMPLATE } };

    actor; effectId;
    constructor(options) {
      super(options);
      this.actor = options.actor;
      this.effectId = options.effectId;
    }
    get title() { return viewForInstance(this.actor, this.effectId)?.name ?? L("BUXA.FxChip.Unknown"); }
    get bxfStateKey() { return `fx-sheet:${keyOf(this.actor, this.effectId)}`; }

    async _prepareContext() {
      return { fxs: viewForInstance(this.actor, this.effectId) };
    }

    /** GM: "Edit effect" in the title bar while the Effect it came from still exists. */
    async _renderFrame(options) {
      const frame = await super._renderFrame(options);
      if (isGM() && templateOf(find(this.actor, this.effectId)?.instance.template)) {
        const button = frame.ownerDocument.createElement("button");
        button.type = "button";
        button.className = "header-control bxf-configure-btn";
        button.dataset.action = "bxfFxEdit";
        button.textContent = L("BUXA.FxSheet.Edit");
        const close = frame.querySelector("[data-action=close]");
        close ? close.before(button) : frame.querySelector(".window-header")?.append(button);
      }
      return frame;
    }

    static async #remove(_event, button) {
      button.disabled = true;
      const res = await effects.remove(this.actor, this.effectId);
      if (res.ok) return;
      if (button.isConnected) button.disabled = false;
      notices.warn(L(`BUXA.FxChip.Why.${res.reason}`));
    }

    static #edit() {
      const item = templateOf(find(this.actor, this.effectId)?.instance.template);
      if (item) openEditor(item.uuid);
    }

    _onClose(options) {
      open.delete(keyOf(this.actor, this.effectId));
      super._onClose(options);
    }
  }

  // An open sheet follows its effect: redrawn when it changes (stacks, time), closed when it ends.
  env.Hooks.on("updateActiveEffect", (ae) => { if (ae.parent) open.get(keyOf(ae.parent, ae.id))?.render(); });
  env.Hooks.on("deleteActiveEffect", (ae) => { if (ae.parent) open.get(keyOf(ae.parent, ae.id))?.close(); });

  /** Open (or bring forward) the sheet of an effect running on an actor. */
  function openFor(actor, id) {
    const c = find(actor, id);
    if (!c || !mayOpen(c.instance.effect, isGM())) return null;
    const key = keyOf(actor, id);
    let app = open.get(key);
    if (!app) {
      app = new EffectSheet({ actor, effectId: id });
      open.set(key, app);
    }
    app.render({ force: true });
    return app;
  }

  return { open: openFor, viewForItem, isEffectItem, editItem: (item) => openEditor(item.uuid), EffectSheet };
}
