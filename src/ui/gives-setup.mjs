import { setGives, invalidateGives } from "./base/gives.mjs";
import { createGiveIconsClass } from "./apps/give-icons.mjs";
import { createCategoriesClass } from "./apps/categories-window.mjs";
import { registerSettingsRun } from "./apps/settings-runs.mjs";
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
  // Board 109 A: the Categories tab of the Items sidebar replaces the small window; the window stays only with
  // Foundry's own directory (Buxa directories switched off).
  const openCategories = () => {
    const dir = env.ui?.items;
    if (typeof dir?.showSegment !== "function") return (env.foundry.applications.instances.get("bxf-categories") ?? new Categories()).render({ force: true });
    env.ui.sidebar?.changeTab("items", "primary");
    if (env.ui.sidebar && !env.ui.sidebar.expanded) env.ui.sidebar.expand();
    return dir.showSegment("categories");
  };
  registerSettingsRun("openCategories", openCategories);
  env.Hooks.on("buxa.openCategories", () => { if (env.game.user.isGM) openCategories(); });
  return { GiveIcons, Categories, Economy, openEconomy: () => (env.foundry.applications.instances.get("bxf-economy") ?? new Economy()).render({ force: true }), openCategories, openIcons: () => (env.foundry.applications.instances.get("bxf-give-icons") ?? new GiveIcons()).render({ force: true }) };
}
