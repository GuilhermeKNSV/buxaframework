import { tagView, toggleTag } from "../../core/categories/categories.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { createCategoryActions } from "./category-actions.mjs";

/**
 * Board 109 A (owner 2026-12-05): Configure's Categories page. Every category is a row (colour, name, how many items
 * and actors use it, In / —); a click puts this item in or takes it out. The box on top finds one as you type and
 * makes it with Enter (GM); + New category does the same. Right-click a row: Rename · Colour · Delete.
 */
export function categoryTagsView(env, draft) {
  const v = tagView(env.game.settings.get(MODULE_ID, "categories"), draft);
  const acts = createCategoryActions(env);
  const use = acts.usage();
  const rows = v.all.map((c) => ({ ...c, use: acts.useText(use.get(c.id)) }));
  return { ...v, rows, canCreate: env.game.user.isGM, none: !v.picked.length, empty: !rows.length, summary: v.picked.map((c) => c.name).join(", ") };
}

/** get() → draft · set(next) → re-render with it */
export function wireCategoryConfig(root, { scope, env, get, set }) {
  const acts = createCategoryActions(env);
  const refresh = () => set(get());
  const box = () => root.querySelector("[data-cat-find]");
  async function make() {
    const name = box()?.value.trim();
    if (!name) return box()?.focus();
    const known = acts.list().find((c) => c.name.toLowerCase() === name.toLowerCase());
    const id = known?.id ?? await acts.create(name, "items");
    if (!id) return undefined;
    const draft = get();
    return set(known && draft.categories?.includes(id) ? draft : toggleTag(draft, id));
  }
  scope.listen(root, "click", (event) => {
    if (event.target.closest?.("[data-cat-manage]")) return env.Hooks.callAll("buxa.openCategories");
    if (event.target.closest?.("[data-cat-new]")) return make();
    const row = event.target.closest?.("[data-cat-toggle]");
    if (row && root.contains(row)) set(toggleTag(get(), row.dataset.catToggle));
    return undefined;
  });
  // Typing filters the rows in place (no redraw, the box keeps focus); Enter makes or picks it.
  scope.listen(root, "input", (event) => {
    if (!event.target.matches?.("[data-cat-find]")) return;
    const q = event.target.value.trim().toLowerCase();
    for (const r of root.querySelectorAll(".bxf-catrows [data-cat-toggle]")) r.hidden = Boolean(q) && !r.dataset.catName.toLowerCase().includes(q);
  });
  scope.listen(root, "keydown", (event) => {
    if (!event.target.matches?.("[data-cat-find]") || event.key !== "Enter") return;
    event.preventDefault();
    make();
  });
  scope.listen(root, "contextmenu", async (event) => {
    const row = event.target.closest?.(".bxf-catrows [data-cat-toggle]");
    if (!row) return;
    event.preventDefault();
    await acts.menu(row.dataset.catToggle, row);
    refresh();
  });
}
