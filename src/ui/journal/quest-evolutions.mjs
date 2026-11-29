import { MODULE_ID } from "../../data/module.mjs";
import { evolutionService } from "../evolutions/evolution-service.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { readProgress, questProgress, doneBy } from "../../core/items/evolutions.mjs";

/**
 * Item evolution quests that tick themselves (owner 2026-11-29, board 101): a checkbox quest "done by" reading a
 * journal (q.read) or by a journal quest being marked done (q.quest). Ticks every matching quest on the given
 * characters' items. → number ticked
 */
export async function tickEvolutionQuests(actors, match) {
  const progress = evolutionService()?.progress;
  if (!progress) return 0;
  let n = 0;
  for (const actor of actors) {
    for (const item of actor.items ?? []) {
      const rules = readItemRules(item._source?.flags?.[MODULE_ID]?.item);
      if (!rules?.evolutions?.length) continue;
      const p = readProgress(item._source?.flags?.[MODULE_ID]?.evolution);
      for (const evo of rules.evolutions) for (const q of evo.quests) {
        if (match(q) && questProgress(q, p, evo.id).value < 1) { await progress.set(item, evo.id, q.id, 1); n += 1; }
      }
    }
  }
  return n;
}

/** The GM marked a journal quest done: every character's evolution quests that wait for it are done. */
export const setEvolutionQuestsDone = (env, questUuid) =>
  tickEvolutionQuests((env.game.actors?.contents ?? []).filter((a) => a.type === "character"), (q) => doneBy(q) === "quest" && q.quest === questUuid);
