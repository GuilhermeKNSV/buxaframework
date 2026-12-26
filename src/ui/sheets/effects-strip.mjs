import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { wireItemTooltip } from "../base/item-tooltip.mjs";
import { effectWords } from "../base/effect-words.mjs";
import { effectDrag, EFFECT_DRAG_TYPE } from "../base/effect-drag.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { canRemove } from "../../core/effects/instances.mjs";
import { seenNow } from "../../core/effects/special.mjs";
import { buildStripView, buildCardsView, buildChipTip } from "./effects-strip-context.mjs";
import { createEffectCards } from "./effect-cards.mjs";

/**
 * Effects on the Buxa actor sheet: the chips strip under the header (M5-6; design m5/EffectChips, option A), the
 * cards beside the sheet (M5-7; design m5/EffectCards, owner pick A: cards when there is room, the strip when not),
 * the hover card with Remove, and "drop an Effect on the sheet to add it as a condition" (effects R34).
 * deps: { env, effects: { list, remove, dropCondition }, playersRemoveHarmful(), resourceLabel(id),
 *         settings() → { show, side, size }, openSheet(actor, id) }
 */
export function createEffectsStrip({ env, effects, playersRemoveHarmful, resourceLabel, settings = () => ({ show: "strip", side: "auto", size: "auto" }), openSheet = () => {} }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const attribute = (key) => { const a = env.CONFIG.DND5E?.abilities?.[key]; return a ? L(a.label ?? key) : key; };
  const why = (reason) => notices.warn(L(`BUXA.FxChip.Why.${reason}`));
  const isGM = () => env.game.user.isGM === true;

  const context = (actor) => buildStripView(effects.list(actor), { canDrop: actor.isOwner === true, format: F, localize: L, isGM: isGM(), mode: settings().show });
  const isEffect = (item) => readItemRules(item?._source?.flags?.[MODULE_ID]?.item)?.kind === "effect";
  // What a player cannot read, a player cannot remove (a Locked or Hidden effect is the GM's to end).
  const allowed = (actor, instance) => seenNow(instance, isGM()) === "full"
    && canRemove({ isGM: isGM(), isOwner: actor.isOwner === true, nature: instance.effect.nature, playersRemoveHarmful: playersRemoveHarmful() === true });
  const found = (actor, id) => effects.list(actor).find((c) => c.id === id);

  async function drop(sheet, item) {
    // Owner 2026-12-05: only the GM puts an effect on by dropping it (players get theirs from items, skills and trees).
    if (!isGM()) { why("gm-drops"); return false; }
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

  /** Delete on a focused chip or card: removes it when allowed, says why when not. */
  function keyRemove(sheet, id) {
    const c = found(sheet.actor, id);
    if (!c || c.instance.via === "equipped") return;
    if (allowed(sheet.actor, c.instance)) remove(sheet, c.id);
    else if (seenNow(c.instance, isGM()) === "full") notices.toast({ text: F("BUXA.FxChip.GmOnlyNote", { name: "{name}" }), name: c.instance.name, color: "var(--bxf-invalid)", warn: true });
  }

  async function tip(actor, id) {
    const c = found(actor, id);
    if (!c) return null;
    const view = buildChipTip(c.id, c.instance, {
      ...effectWords(env),
      localize: L, format: F, resource: resourceLabel, attribute, field: (f) => L(`BUXA.Fx.Field.${f}`),
      userName: (uid) => env.game.users.get(uid)?.name ?? "", canRemove: allowed(actor, c.instance), isGM: isGM()
    });
    return env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/effects/chip-tip.hbs`, { ...view, actor: actor.uuid });
  }

  const cards = createEffectCards({
    env, settings, tip, open: openSheet, remove, keyRemove,
    view: (actor) => buildCardsView(effects.list(actor), { isGM: isGM(), localize: L, format: F, allowed: (instance) => allowed(actor, instance) })
  });

  function wire(sheet) {
    const root = sheet.element;
    const sc = sheet.bxfScope;
    const doc = root.ownerDocument;
    const actor = () => sheet.actor;
    cards.wire(sheet);

    wireItemTooltip(root, { scope: sc, selector: "[data-fx-chip]", delay: 250, build: (el) => tip(actor(), el.dataset.fxChip) });
    // Clicking a chip opens the effect sheet (board 16).
    sc.listen(root, "click", (e) => {
      const chip = e.target.closest?.("[data-fx-chip]");
      if (chip) openSheet(actor(), chip.dataset.fxChip);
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
      e.preventDefault();
      keyRemove(sheet, chip.dataset.fxChip);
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

  return { context, wire, isEffect, drop, afterRender: cards.refresh, place: cards.place, remove, allowed };
}
