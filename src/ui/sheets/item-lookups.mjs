import { MODULE_ID } from "../../data/module.mjs";
import { effectWords } from "../base/effect-words.mjs";
import { readCategories } from "../../core/categories/categories.mjs";

/**
 * The world's own names an item card needs, the same for the item sheet, its hover card and Configure's preview.
 * Read on every call, so a renamed slot or category shows at once.
 */
export function itemLookups(env) {
  const { game, CONFIG } = env;
  const read = (key) => { try { return game.settings.get(MODULE_ID, key) ?? null; } catch { return null; } };
  const slots = read("equipment")?.slots ?? [];
  const cats = new Map(readCategories(read("categories")).list.map((c) => [c.id, c]));
  return {
    // Hidden equipment slots an item unlocks, by the name the GM gave them.
    slotName: (id) => {
      const s = slots.find((x) => x.id === id);
      return s ? (s.label && s.label !== s.type.toUpperCase() ? s.label : game.i18n.localize(`BUXA.EqD.Type.${s.type}`)) : null;
    },
    dnaFieldLabels: Object.fromEntries((read("progression")?.fields ?? []).map((f) => [f.id, f.label])),
    // Board 80: dnd5e's damage type names (this language) so "Perfurante" or "Piercing Damage" gets its colour.
    damageNames: Object.fromEntries(Object.entries(CONFIG?.DND5E?.damageTypes ?? {}).map(([k, v]) => [k, game.i18n.localize(v?.label ?? "")])),
    fxWords: effectWords(env),
    category: (id) => cats.get(id) ?? null,
    userName: (id) => game.users?.get?.(id)?.name ?? null
  };
}
