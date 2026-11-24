import { setGives, invalidateGives } from "./base/gives.mjs";
import { createGiveIconsClass } from "./apps/give-icons.mjs";

/**
 * Board 65: the give catalog for every window (item configuration and cards, tree editor and canvas) and the Icons
 * page of Buxa settings. Call at init, after the settings registry. → { openIcons() }
 */
export function setupGives({ env, registry, BuxaAppMixin }) {
  setGives(() => ({ cfg: registry.get("progression"), icons: registry.get("giveIcons"), treeIcons: registry.get("itemDisplay")?.treeIcons !== false, L: (k) => env.game.i18n.localize(k) }));
  env.Hooks.on("updateSetting", (setting) => { if (/\.(progression|giveIcons|itemDisplay)$/.test(setting.key ?? "")) invalidateGives(); });
  const GiveIcons = createGiveIconsClass(env.foundry.applications, BuxaAppMixin, { env, registry });
  return { openIcons: () => (env.foundry.applications.instances.get("bxf-give-icons") ?? new GiveIcons()).render({ force: true }) };
}
