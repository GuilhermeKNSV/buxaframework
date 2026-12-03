import { tagView, toggleTag, addCategory, readCategories } from "../../core/categories/categories.mjs";
import { MODULE_ID } from "../../data/module.mjs";

/**
 * Board 95 A: the Categories row of the Overview page (item configuration). Picked categories show as chips (click
 * to remove); typing finds one or, for the GM, creates it on the spot (Enter).
 */
export function categoryTagsView(env, draft) {
  const v = tagView(env.game.settings.get(MODULE_ID, "categories"), draft);
  return { ...v, canCreate: env.game.user.isGM, none: !v.picked.length };
}

/** get() → draft · set(next) → re-render with it */
export function wireCategoryConfig(root, { scope, env, get, set, warn }) {
  scope.listen(root, "click", (event) => {
    if (event.target.closest?.("[data-cat-manage]")) return env.Hooks.callAll("buxa.openCategories");
    const chip = event.target.closest?.("[data-cat-toggle]");
    if (chip && root.contains(chip)) set(toggleTag(get(), chip.dataset.catToggle));
  });
  scope.listen(root, "keydown", async (event) => {
    const box = event.target.closest?.("[data-cat-add]");
    if (!box || event.key !== "Enter") return;
    event.preventDefault();
    const name = box.value.trim();
    if (!name) return;
    const setting = env.game.settings.get(MODULE_ID, "categories");
    const known = readCategories(setting).list.find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (known) return set(toggleTag(get(), known.id));
    if (!env.game.user.isGM) return warn("BUXA.Cat.OnlyGm");
    const res = addCategory(setting, name);
    if (res.error) return warn(`BUXA.Cat.Why.${res.error}`);
    await env.game.settings.set(MODULE_ID, "categories", res.setting);
    set(toggleTag(get(), res.id));
  });
}
