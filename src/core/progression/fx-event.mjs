/**
 * Scene FX events (spec progression R38-R43, R69). Pure: build, validate, dedupe.
 * Every client plays an event once, keyed by a stable id (no time-window dedupe).
 */
import { RARITIES } from "../rarity.mjs";

export const FX_TYPES = Object.freeze(["level", "rebirth"]);

/** From a progression:changed payload; null when it should not play (level down, disabled, no change). */
export function fxEventFrom({ action, result, actorUuid, sceneId, rev, cfg, attrLabel }) {
  if (action === "progression-level") {
    if (!cfg.fx.levelUp || !(result.to > result.from)) return null;
    return { id: `${actorUuid}:level:${rev}`, type: "level", actorUuid, sceneId, value: result.to, from: result.from, name: "", rarity: "legendary" };
  }
  if (action === "progression-rebirth") {
    if (!cfg.fx.rebirth) return null;
    const tierList = cfg.rebirthTiers;
    const tier = tierList[Math.min(result.tier, tierList.length) - 1];
    return { id: `${actorUuid}:rebirth:${rev}`, type: "rebirth", actorUuid, sceneId, value: result.tier, name: attrLabel ?? "", rarity: tier?.rarity ?? "uncommon" };
  }
  return null;
}

/** Socket payloads are untrusted: accept only the exact shape. */
export function validFxEvent(e) {
  return !!e && typeof e === "object"
    && typeof e.id === "string" && e.id.length < 300
    && FX_TYPES.includes(e.type)
    && typeof e.actorUuid === "string" && e.actorUuid.length < 200
    && (e.sceneId === null || typeof e.sceneId === "string")
    && Number.isInteger(e.value) && e.value >= 0 && e.value < 100000
    && typeof e.name === "string" && e.name.length <= 60
    && RARITIES.includes(e.rarity);
}

/** Remembers played ids (bounded) so a replay or echo never plays twice. */
export function createSeen(limit = 200) {
  const seen = new Set();
  return (id) => {
    if (seen.has(id)) return false;
    seen.add(id);
    if (seen.size > limit) seen.delete(seen.values().next().value);
    return true;
  };
}
