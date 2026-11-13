import { createKill } from "../services/kill.mjs";
import { createCombatTurns } from "./combat-turns.mjs";

/**
 * M10-1: starts the combat turn stream (active GM): effect ticks and durations, recharge, automatic defeat at 0 HP.
 * Builds the kill service on Foundry's documents (M10-2) and the optional auto-kill (combat-death R15, I6):
 * only when the world setting is on, by the active GM, for NPCs the combat stream just marked defeated.
 * deps: { env, runtime: { gateway, authority, registry, events, logger }, inventory, loot, effects }
 */
export function setupKill({ env, runtime, inventory, loot, effects }) {
  const { game, foundry, CONFIG } = env;
  createCombatTurns({ env, events: runtime.events, effects, logger: runtime.logger }).start();
  const kill = createKill({
    gateway: runtime.gateway, authority: runtime.authority, inventory, loot, getRules: () => runtime.registry.get("lootRules"),
    foundry: {
      scene: (id) => game.scenes.get(id),
      actor: (uuid) => foundry.utils.fromUuid(uuid),
      user: (id) => game.users.get(id),
      tokensOf: (actor, scene) => scene.tokens.filter((t) => t.actor === actor || (t.actorLink && t.actorId === actor.id)),
      grid: (scene) => ({ size: scene.grid.size, distance: scene.grid.distance, rect: scene.dimensions.sceneRect }),
      combatantsOf: (token) => game.combats.contents.flatMap((c) => c.combatants.filter((x) => x.tokenId === token.id && x.sceneId === token.parent?.id)),
      defeatedStatus: CONFIG.specialStatusEffects.DEFEATED
    },
    events: runtime.events, logger: runtime.logger
  });
  kill.register();
  runtime.events.on("combat:defeated", ({ combatant, defeated }) => {
    if (!defeated || !game.user.isActiveGM || runtime.registry.get("autoKill") !== true || combatant.actor?.type !== "npc") return;
    kill.kill({ sceneId: combatant.sceneId, tokenId: combatant.tokenId }).then((r) => { if (!r.ok) runtime.logger.warn(`auto-kill of ${combatant.name} failed: ${r.reason}`); });
  });
  return kill;
}
