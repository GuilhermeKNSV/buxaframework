import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { wireItemTooltip } from "../base/item-tooltip.mjs";
import { effectDrag, EFFECT_DRAG_TYPE } from "../base/effect-drag.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { canRemove } from "../../core/effects/instances.mjs";
import { buildStripView, buildChipTip } from "./effects-strip-context.mjs";

/**
 * The effects strip of the Buxa actor sheet (M5-6; design m5/EffectChips, option A): a chip per active effect under
 * the header, a hover card with Remove, and "drop an Effect on the sheet to add it as a condition" (effects R34).
 * deps: { env, effects: { list, remove, dropCondition }, playersRemoveHarmful(), resourceLabel(id), enabled() }
 */
export function createEffectsStrip({ env, effects, playersRemoveHarmful, resourceLabel, enabled = () => true }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const attribute = (key) => { const a = env.CONFIG.DND5E?.abilities?.[key]; return a ? L(a.label ?? key) : key; };
  const why = (reason) => notices.warn(L(`BUXA.FxChip.Why.${reason}`));

  // Rule 10: each user may switch the strip off (client setting "Effects strip on the sheet").
  const context = (actor) => (enabled() ? buildStripView(effects.list(actor), { canDrop: actor.isOwner === true, format: F }) : { show: false, empty: true, chips: [], canDrop: false });
  const isEffect = (item) => readItemRules(item?._source?.flags?.[MODULE_ID]?.item)?.kind === "effect";
  const allowed = (actor, instance) => canRemove({ isGM: env.game.user.isGM === true, isOwner: actor.isOwner === true, nature: instance.effect.nature, playersRemoveHarmful: playersRemoveHarmful() === true });

  async function drop(sheet, item) {
    const res = await effects.dropCondition(sheet.actor, item.uuid);
    if (!res.ok) why(res.reason);
    return res.ok;
  }

  async function remove(sheet, id, button = null) {
    if (button) button.disabled = true;
    const res = await effects.remove(sheet.actor, id);
    if (!res.ok) { if (button?.isConnected) button.disabled = false; why(res.reason); }
    return res.ok;
  }

  function wire(sheet) {
    const root = sheet.element;
    const sc = sheet.bxfScope;
    const doc = root.ownerDocument;
    const actor = () => sheet.actor;
    const found = (id) => effects.list(actor()).find((c) => c.id === id);

    wireItemTooltip(root, {
      scope: sc, selector: "[data-fx-chip]", delay: 250,
      build: async (el) => {
        const c = found(el.dataset.fxChip);
        if (!c) return null;
        const view = buildChipTip(c.id, c.instance, {
          localize: L, format: F, resource: resourceLabel, attribute, field: (f) => L(`BUXA.Fx.Field.${f}`),
          userName: (id) => env.game.users.get(id)?.name ?? "", canRemove: allowed(actor(), c.instance), isGM: env.game.user.isGM
        });
        return env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/effects/chip-tip.hbs`, { ...view, actor: actor().uuid });
      }
    });
    // The hover card lives on the page, outside the window: its Remove button is caught here.
    sc.listen(doc, "click", (e) => {
      const b = e.target.closest?.("[data-fx-remove]");
      if (b && b.dataset.actor === actor().uuid && !b.disabled) remove(sheet, b.dataset.fxRemove, b);
    });
    // Keyboard: Delete on a focused chip removes it, when allowed.
    sc.listen(root, "keydown", (e) => {
      const chip = e.target.closest?.("[data-fx-chip]");
      if (!chip || (e.key !== "Delete" && e.key !== "Backspace")) return;
      const c = found(chip.dataset.fxChip);
      if (!c || c.instance.via === "equipped") return;
      e.preventDefault();
      if (allowed(actor(), c.instance)) remove(sheet, c.id);
      else notices.toast({ text: F("BUXA.FxChip.GmOnlyNote", { name: "{name}" }), name: c.instance.name, color: "var(--bxf-invalid)", warn: true });
    });

    // An effect dragged from the Effects list announces itself, so the strip can say what a drop will do.
    const strip = () => root.querySelector("[data-fx-strip]");
    const over = (e) => actor().isOwner && e.dataTransfer?.types?.includes(EFFECT_DRAG_TYPE);
    const clear = () => strip()?.classList.remove("is-drop");
    sc.listen(root, "dragover", (e) => {
      if (!over(e)) return;
      const s = strip();
      if (!s || s.classList.contains("is-drop")) return;
      const hint = s.querySelector("[data-fx-drop-hint]");
      if (hint) hint.textContent = effectDrag.name ? F("BUXA.FxChip.DropNamed", { name: effectDrag.name }) : L("BUXA.FxChip.Drop");
      s.classList.add("is-drop");
    });
    sc.listen(root, "dragleave", (e) => { if (!root.contains(e.relatedTarget)) clear(); });
    sc.listen(root, "drop", clear, true);
    sc.listen(doc, "dragend", clear);
  }

  return { context, wire, isEffect, drop };
}
