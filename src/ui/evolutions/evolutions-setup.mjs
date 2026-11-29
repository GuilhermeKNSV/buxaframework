import { createEvolutionProgress } from "../../services/evolution-progress.mjs";
import { createEvolutionCards, wireEvolutionCards } from "../chat/evolution-cards.mjs";
import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { setEvolutionService } from "./evolution-service.mjs";
import { createQuestTracker } from "./quest-tracker.mjs";
import { questAction } from "../sheets/evolution-sheet.mjs";

/**
 * Evolution Quests (board 70): the progress service and its chat cards. Returns the service, which the sheet
 * section and the pinned tracker use. deps: { env, gateway, registry }
 */
export function setupEvolutions({ env, gateway, registry, becomes = null }) {
  const resourceLabel = (id) => (registry.get("progression")?.resources ?? []).find((r) => r.id === id)?.label ?? id;
  const cards = createEvolutionCards({ env, resourceLabel });
  const progress = createEvolutionProgress({
    moduleId: MODULE_ID, gateway, cards, becomes,
    user: () => ({ id: env.game.user.id, name: env.game.user.name, isGM: env.game.user.isGM === true }),
    logger: { warn: (m, e) => console.warn(`Buxa | ${m}`, e) }
  });
  wireEvolutionCards({ env, progress, cards });
  env.Hooks.once("setup", () => env.foundry.applications.handlebars.loadTemplates({
    "bxf-evo-quest": `${TEMPLATE_ROOT}/evolutions/quest.hbs`, "bxf-evo-section": `${TEMPLATE_ROOT}/evolutions/section.hbs`, "bxf-evo-config": `${TEMPLATE_ROOT}/evolutions/config.hbs`
  }));
  const pins = createQuestTracker({ env, gateway, act: (card, target, item) => questAction(env, card, target, item) });
  setEvolutionService({ progress, resourceLabel, pins });
  return progress;
}
