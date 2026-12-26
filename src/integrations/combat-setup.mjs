import { createKill } from "../services/kill.mjs";
import { createCombatTurns } from "./combat-turns.mjs";
import { createEncounter } from "../services/encounter.mjs";
import { createNpcPlacement } from "./npc-placement.mjs";
import { createFormationPlacement } from "./formation-placement.mjs";
import { installDeathMarks } from "./death-marks.mjs";
import { installTokenNumbers } from "./token-numbers.mjs";
import { createPlans } from "../services/plans.mjs";
import { installMovementRuler } from "./movement-ruler.mjs";
import { installTurnMarker } from "./turn-marker.mjs";
import { installTokenHud } from "./token-hud.mjs";
import { installLookAnim } from "./look-anim.mjs";
import { createTokenStampOf, installTokenRings } from "./token-rings.mjs";
import { createLooks } from "../services/looks.mjs";
import { MODULE_ID } from "../data/module.mjs";
import { readNpc } from "../core/npc/npc.mjs";
import { installCombatDead } from "./combat-dead.mjs";
import { installDeadUnder } from "./dead-under.mjs";
import { createEffectCue } from "./effect-cue.mjs";
import { createTurnCamera } from "./turn-camera.mjs";
import { installTokenEffects } from "./token-effects.mjs";
import { PAN_MS, READ_MS } from "../core/effects/turn-cue.mjs";

/**
 * M10-1: starts the combat turn stream (active GM): effect ticks and durations, recharge, automatic defeat at 0 HP.
 * Builds the kill service on Foundry's documents (M10-2) and the optional auto-kill (combat-death R15, I6):
 * only when the world setting is on, by the active GM, for NPCs the combat stream just marked defeated.
 * M10-4: the encounter service (native Combat documents) and the NPC placement ghost for the combat pane.
 * deps: { env, runtime: { gateway, authority, registry, events, logger }, inventory, loot, effects, notify: { warn },
 *   rarityRing: { make, moves } (ui/tokens/rarity-ring) }
 * Board 52 B: encounter plans (fights made ahead) and the group placement that drops a plan's formation.
 * → { kill, encounter, placement, formation, plans, turns, looks }
 */
export function setupCombat({ env, runtime, inventory, loot, effects, notify, rarityRing = null }) {
  const { game, foundry, CONFIG } = env;
  // Board 42: Buxa's movement ruler and turn marker (settings movementRuler / turnMarker; off gives Foundry's).
  installMovementRuler({ env, enabled: () => runtime.registry.get("movementRuler") !== false, template: `modules/${MODULE_ID}/templates/canvas/waypoint-label.hbs` });
  // Owner 2026-11-13: a leaner token right-click menu (setting tokenHudLean).
  // Board 43: looks (cards of token + full-body picture), switched from the token's right-click with an animation.
  const looks = createLooks({ gateway: runtime.gateway, scene: () => env.canvas?.scene ?? null });
  const tokenArt = createTokenStampOf({ groups: () => runtime.registry.get("tokenGroups") });
  installLookAnim({ env, colorOf: tokenArt.colorOf });
  // Owner 2026-12-23: a token's ring can wear a rarity, alive on the map.
  if (rarityRing) installTokenRings({ env, stampOf: tokenArt.stampOf, makeRing: rarityRing.make, moves: rarityRing.moves });
  installTokenHud({ env, enabled: () => runtime.registry.get("tokenHudLean") !== false, looks });
  // Board 49 A: a Boss's turn marker is red and thicker (setting bossLook).
  const isBoss = (actor) => actor?.type === "npc" && readNpc(actor._source?.flags?.[MODULE_ID]?.npc).kind === "boss";
  const marker = installTurnMarker({ env, enabled: () => runtime.registry.get("turnMarker") !== false, style: () => runtime.registry.get("turnMarkerStyle") ?? "pointer",
    boss: (token) => runtime.registry.get("bossLook") !== false && isBoss(token.actor) });
  runtime.events.on("setting.changed", (p) => { if (["turnMarker", "turnMarkerStyle", "bossLook"].includes(p?.key)) marker?.refreshAll(); });
  // Board 53 A: Buxa chips for HP changes and effects over tokens (switch tokenNumbers).
  const numbers = installTokenNumbers({ env, enabled: () => runtime.registry.get("tokenNumbers") !== false, enemyNumbers: () => runtime.registry.get("tokenNumbersEnemies") === true });
  const marksWanted = () => runtime.registry.get("deathMarks") === true;
  const marks = installDeathMarks({ env, enabled: marksWanted });
  installDeadUnder({ env });
  installCombatDead({ env, logger: runtime.logger });
  // Owner 2026-12-24: a unit's running effects over its token; a turn's hits strike it first; the camera can follow the turn.
  const flash = createEffectCue({ env, tokens: installTokenEffects({ env, logger: runtime.logger }), hush: numbers.hush, enemyNumbers: () => runtime.registry.get("tokenNumbersEnemies") === true });
  const camera = createTurnCamera({ env, logger: runtime.logger, due: effects.due, flashUntil: flash.until, modes: () => ({ gm: runtime.registry.get("turnCameraGm"), players: runtime.registry.get("turnCameraPlayers") }) });
  let shownAt = 0;
  const cue = async (list, phase) => {
    // The cameras are on their way to this unit: flash once they are there.
    if (phase === "start" && camera.on()) await new Promise((done) => env.setTimeout(done, PAN_MS + Math.max(0, READ_MS - (Date.now() - shownAt))));
    await flash.play(list);
    shownAt = Date.now();
  };
  const turns = createCombatTurns({ env, events: runtime.events, effects, logger: runtime.logger, marks: marksWanted, cue });
  turns.start();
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
    events: runtime.events, logger: runtime.logger, dropCarried: () => runtime.registry.get("npcInventoryDrops") !== false,
    marks: { wanted: marksWanted, clear: (actor, status) => marks.clear(actor, status) }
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
  const formation = createFormationPlacement({ env, encounter, notify });
  const plans = createPlans({
    registry: runtime.registry, encounter, isGM: () => game.user.isGM,
    partyIds: () => game.actors.filter((a) => a.type === "character" && a.hasPlayerOwner).map((a) => a.id),
    actorOf: (id) => game.actors.get(id), tokensOf: (scene, actorId) => scene.tokens.filter((t) => t.actorId === actorId)
  });
  return { kill, encounter, placement, formation, plans, turns, looks };
}
