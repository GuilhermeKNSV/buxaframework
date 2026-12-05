import { categoryMods, fieldsForPurpose, tagsOf, readActorCategories } from "../core/categories/categories.mjs";
import { readPlayedRules } from "../core/items/played.mjs";
import { readDna, activeIds } from "../core/dna/dna.mjs";
import { readForms, formTags } from "../core/forms/forms.mjs";
import { readSummon } from "../core/summons/summon.mjs";
import { MODULE_ID } from "../data/module.mjs";

/**
 * Board 95 A: the category bonuses one use gets. → catBoost(item, rules) → { cost, forPurpose(purpose) } (item-use dep)
 * deps: { progression (categoryIncs), targets() → [actor] (the user's targeted tokens), extraTags?(actor) → [id] }
 * A target's categories are those of its active DNA and active forms, its own (board 109), plus extraTags.
 */
export function createCategoryBoost({ progression, targets = () => [], extraTags = () => [] }) {
  /** The categories an actor counts as (for "against"). */
  function actorTags(actor) {
    const out = new Set(extraTags(actor) ?? []);
    const items = [...(actor?.items ?? [])];
    const active = activeIds(readDna(actor?._source?.flags?.[MODULE_ID]?.dna), items.map((i) => i.id));
    for (const it of items) if (active.has(it.id)) for (const t of tagsOf(readPlayedRules(it._source?.flags?.[MODULE_ID]))) out.add(t);
    // Board 100: what a summon counts as (its own setup).
    const base = actor?.isToken ? actor.baseActor ?? actor : actor;
    for (const t of readSummon(base?._source?.flags?.[MODULE_ID]?.summon).categories) out.add(t);
    // Board 109 A: categories put on the actor itself (its sheet, Edit many, Quick edit).
    for (const t of readActorCategories(actor?._source?.flags?.[MODULE_ID]?.categories ?? base?._source?.flags?.[MODULE_ID]?.categories)) out.add(t);
    // Board 95: the forms it is in.
    for (const t of formTags(readForms(actor?._source?.flags?.[MODULE_ID]?.forms), (id) => readPlayedRules(actor.items?.get?.(id)?._source?.flags?.[MODULE_ID]))) out.add(t);
    return [...out];
  }

  /** Categories every targeted token shares (one roll hits them all, so the bonus needs all of them). */
  function sharedTargetTags() {
    const list = targets();
    if (!list.length) return [];
    return list.map(actorTags).reduce((a, b) => a.filter((t) => b.includes(t)));
  }

  return {
    actorTags,
    sharedTargetTags,
    boost(item, rules) {
      const incs = progression.categoryIncs(item.actor) ?? [];
      const tags = tagsOf(rules);
      if (!incs.length) return null;
      const against = sharedTargetTags();
      const sum = (fields) => fields.map((field) => categoryMods(incs, { tags, field, against })).reduce((a, b) => ({ flat: a.flat + b.flat, percent: a.percent + b.percent }), { flat: 0, percent: 0 });
      return { cost: sum(["cost"]), forPurpose: (purpose) => sum(fieldsForPurpose(purpose)) };
    }
  };
}
