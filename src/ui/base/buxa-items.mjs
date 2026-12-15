import { MODULE_ID } from "../../data/module.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { notices } from "./notices.mjs";

/**
 * Buxa items only (owner 2026-11-15): plain dnd5e items with no Buxa configuration never show in a picker (skill tree
 * library, item choices in item configuration) and are refused when dropped where an item is picked.
 * Works on documents and on compendium index entries indexed with `flags.buxaframework.item`.
 */
export const buxaRulesOf = (d) => readItemRules((d?._source?.flags ?? d?.flags)?.[MODULE_ID]?.item);
export const isBuxaItem = (d) => buxaRulesOf(d) !== null;
/** What a picker lists (owner 2026-12-12): Buxa items, but never a mob-only skill (those are only dragged onto NPCs). */
export const isPickable = (d) => { const r = buxaRulesOf(d); return r !== null && r.mobOnly !== true; };

/**
 * A drop meant to pick an item: → the Buxa item document, or null (with a short warning when it is a plain item).
 * data: the parsed drag data ({ type: "Item", uuid }).
 */
export async function pickedBuxaItem(env, data) {
  if (data?.type !== "Item" || !data.uuid) return null;
  const doc = await env.foundry.utils.fromUuid(data.uuid).catch(() => null);
  if (!doc || doc.documentName !== "Item") return null;
  if (!isBuxaItem(doc)) { notices.warn(env.game.i18n.localize("BUXA.Item.OnlyBuxa")); return null; }
  return doc;
}
