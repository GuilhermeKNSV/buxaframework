import { MODULE_ID } from "../../data/module.mjs";
import { createEvolutionProgress } from "../../services/evolution-progress.mjs";
import { createEvolutionCards, wireEvolutionCards } from "../chat/evolution-cards.mjs";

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
  return progress;
}
