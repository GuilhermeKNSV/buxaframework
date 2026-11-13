import { createKill } from "../services/kill.mjs";
import { createCombatTurns } from "./combat-turns.mjs";
import { createEncounter } from "../services/encounter.mjs";
import { createNpcPlacement } from "./npc-placement.mjs";
import { createDockPortraits } from "./dock-portraits.mjs";

/**
 * M10-1: starts the combat turn stream (active GM): effect ticks and durations, recharge, automatic defeat at 0 HP.
 * Builds the kill service on Foundry's documents (M10-2) and the optional auto-kill (combat-death R15, I6):
 * only when the world setting is on, by the active GM, for NPCs the combat stream just marked defeated.
 * M10-4: the encounter service (native Combat documents) and the NPC placement ghost for the combat pane.
 * deps: { env, runtime: { gateway, authority, registry, events, logger }, inventory, loot, effects, notify: { warn } }
 * → { kill, encounter, placement }
 */
export function setupCombat({ env, runtime, inventory, loot, effects, notify }) {
  const { game, foundry, CONFIG } = env;
  createCombatTurns({ env, events: runtime.events, effects, logger: runtime.logger }).start();
  // M10-5: Combat Tracker Dock portraits show the full-body image (setting "dockPortraits"; needs the Dock module).
  createDockPortraits({ env, enabled: () => runtime.registry.get("dockPortraits") === true, events: runtime.events, logger: runtime.logger }).start();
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
  const encounter = createEncounter({
    docs: {
      createCombat: (data) => CONFIG.Combat.documentClass.create(data),
      tokenData: async (actor, data) => (await actor.getTokenDocument(data)).toObject(),
      createTokens: (scene, data) => scene.createEmbeddedDocuments("Token", data),
      deleteTokens: (scene, ids) => scene.deleteEmbeddedDocuments("Token", ids),
      sceneOf: (combat) => combat.scene ?? null
    },
    defeatedStatus: CONFIG.specialStatusEffects.DEFEATED, logger: runtime.logger
  });
  const why = (c) => (game.i18n.has(`BUXA.Cp.Why.${c}`) ? game.i18n.localize(`BUXA.Cp.Why.${c}`) : c);
  const placement = createNpcPlacement({ env, encounter, notify, why });
  return { kill, encounter, placement };
}
