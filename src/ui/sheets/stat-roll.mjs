import { fillEmptyDice } from "../../core/dice/fill-empty.mjs";
import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { rollMenu } from "./actor-sheet-context.mjs";

/**
 * An attribute or proficiency roll to chat (the sheet's roll menu; owner 2026-12-13 also from the token card of a
 * creature no player owns). kind: "attribute" | "proficiency"; mode: "normal" | "advantage" | "disadvantage".
 * deps: { env, progression } → { entries(actor, kind, id), roll(actor, kind, id, mode) }
 */
export function createStatRoll({ env, progression }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const render = (path, data) => env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/actor/${path}.hbs`, data);

  function sourceOf(actor, kind, id) {
    const st = progression.state(actor);
    return kind === "attribute" ? st.attributes[id] : st.proficiencies.find((p) => p.id === id);
  }

  /** The three ways to roll it (normal, advantage, disadvantage) with their formulas. null: no such stat. */
  function entries(actor, kind, id) {
    const src = sourceOf(actor, kind, id);
    return src ? rollMenu(kind === "attribute" ? src.dice : 1, src.modifier, { proficiency: kind === "proficiency", localize: L }) : null;
  }

  async function roll(actor, kind, id, mode = "normal", entry = null) {
    const src = sourceOf(actor, kind, id);
    const pick = entry ?? entries(actor, kind, id)?.find((x) => x.mode === mode);
    if (!src || !pick) return null;
    const r = fillEmptyDice(await new env.foundry.dice.Roll(pick.formula).evaluate());
    const results = r.dice[0]?.results ?? [];
    const tier = kind === "attribute" ? src.tier : null;
    const content = await render("roll-card", {
      label: src.label,
      color: tier ? rarityColorVar(tier.rarity) : "var(--bxf-accent)",
      modeText: pick.mode === "normal" ? "" : pick.label,
      tierText: tier ? F("BUXA.Sheet.RebirthTier", { tag: tier.tag }) : "",
      dice: results.map((x) => ({ result: x.result, kept: x.active !== false && results.length > 1 })),
      modText: src.modifier ? `${src.modifier < 0 ? "−" : "+"} ${Math.abs(src.modifier)}` : "",
      detail: pick.detail,
      total: r.total
    });
    const speaker = env.CONFIG.ChatMessage.documentClass.getSpeaker({ actor });
    return r.toMessage({ speaker, content });
  }

  return { entries, roll };
}
