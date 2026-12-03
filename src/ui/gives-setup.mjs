import { setGives, invalidateGives } from "./base/gives.mjs";
import { createGiveIconsClass } from "./apps/give-icons.mjs";
import { createCategoriesClass } from "./apps/categories-window.mjs";
import { createEconomyClass } from "./apps/economy-window.mjs";

/**
 * Board 65: the give catalog for every window (item configuration and cards, tree editor and canvas) and the Icons
 * page of Buxa settings, and the Categories list (board 95 A). Call at init, after the settings registry. → { openIcons(), openCategories() }
 */
export function setupGives({ env, registry, BuxaAppMixin }) {
  setGives(() => ({ cfg: registry.get("progression"), icons: registry.get("giveIcons"), cats: registry.get("categories"), treeIcons: registry.get("itemDisplay")?.treeIcons !== false, L: (k) => env.game.i18n.localize(k) }));
  env.Hooks.on("updateSetting", (setting) => { if (/\.(progression|giveIcons|itemDisplay|categories)$/.test(setting.key ?? "")) invalidateGives(); });
  const GiveIcons = createGiveIconsClass(env.foundry.applications, BuxaAppMixin, { env, registry });
  const Categories = createCategoriesClass(env.foundry.applications, BuxaAppMixin, { env });
  const Economy = createEconomyClass(env.foundry.applications, BuxaAppMixin, { env });
  // Owner 2026-12-03: the item's Categories field has "Manage…" (GM), which opens this list to rename or remove them.
  env.Hooks.on("buxa.openCategories", () => { if (env.game.user.isGM) (env.foundry.applications.instances.get("bxf-categories") ?? new Categories()).render({ force: true }); });
  return { openEconomy: () => (env.foundry.applications.instances.get("bxf-economy") ?? new Economy()).render({ force: true }), openCategories: () => (env.foundry.applications.instances.get("bxf-categories") ?? new Categories()).render({ force: true }), openIcons: () => (env.foundry.applications.instances.get("bxf-give-icons") ?? new GiveIcons()).render({ force: true }) };
}
