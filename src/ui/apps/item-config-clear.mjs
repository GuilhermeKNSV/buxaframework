import { NEW_ITEM_TYPE } from "../../core/creation/new-document.mjs";

/**
 * Clear item (owner 2026-12-05): one question with both answers, "Clear everything" or "Keep name, picture and
 * rarity", plus Cancel. Nothing is written here: the Configure window clears its draft, and Save (or Apply) writes it.
 * → "all" | "keep" | null
 */
export async function askClear(env, n = 1) {
  const L = (k) => env.game.i18n.localize(k);
  const p = env.document.createElement("p");
  p.textContent = n > 1 ? env.game.i18n.format("BUXA.Clear.AskMany", { n }) : L("BUXA.Clear.Ask");
  const pick = await env.foundry.applications.api.DialogV2.wait({
    window: { title: L("BUXA.Clear.Title") }, classes: ["bxf", "bxf-dialog"], content: p.outerHTML, rejectClose: false,
    buttons: [
      { action: "keep", label: L("BUXA.Clear.Keep"), default: true },
      { action: "all", label: L("BUXA.Clear.All") },
      { action: "cancel", label: L("BUXA.Common.Cancel") }
    ]
  });
  return pick === "all" || pick === "keep" ? pick : null;
}

/**
 * After Clear item, Save also makes a plain item a neutral dnd5e item again (owner 2026-12-05: a cleared Longbow kept
 * "Weapon, Offhand slot", which came from its old dnd5e weapon type). Skills keep their type. null: nothing to change.
 * Verified V14: a type change needs system as a ForcedReplacement (docs/foundry-api-notes.md).
 */
export function clearedTypeChange(env, item, rules) {
  if ((rules?.kind && rules.kind !== "item") || item.type === NEW_ITEM_TYPE) return null;
  const op = env.foundry?.data?.operators?.ForcedReplacement;
  return op ? { type: NEW_ITEM_TYPE, system: op.create({}) } : null;
}
