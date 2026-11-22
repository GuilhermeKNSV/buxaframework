import { createEvolutionProgress } from "../../services/evolution-progress.mjs";
import { createEvolutionCards, wireEvolutionCards } from "../chat/evolution-cards.mjs";
import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";

let current = null;
/** The running service and labels, for the sheet section and the tracker: { progress, resourceLabel } | null. */
export const evolutionService = () => current;

/**
 * Evolution Quests (board 70): the progress service and its chat cards. Returns the service, which the sheet
 * section and the pinned tracker use. deps: { env, gateway, registry }
 */
export function setupEvolutions({ env, gateway, registry }) {
  const resourceLabel = (id) => (registry.get("progression")?.resources ?? []).find((r) => r.id === id)?.label ?? id;
  const cards = createEvolutionCards({ env, resourceLabel });
  const progress = createEvolutionProgress({
    moduleId: MODULE_ID, gateway, cards,
    user: () => ({ id: env.game.user.id, name: env.game.user.name, isGM: env.game.user.isGM === true }),
    logger: { warn: (m, e) => console.warn(`Buxa | ${m}`, e) }
  });
  wireEvolutionCards({ env, progress, cards });
  env.Hooks.once("setup", () => env.foundry.applications.handlebars.loadTemplates({
    "bxf-evo-quest": `${TEMPLATE_ROOT}/evolutions/quest.hbs`, "bxf-evo-section": `${TEMPLATE_ROOT}/evolutions/section.hbs`
  }));
  current = { progress, resourceLabel };
  return progress;
}
