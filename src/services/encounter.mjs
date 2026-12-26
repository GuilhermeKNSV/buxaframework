import { copyName, encounterName, canJoin, placementSpot, reorderUpdates } from "../core/combat/encounter.mjs";
import { isDown } from "../core/combat/turns.mjs";

/**
 * Encounters for the combat pane (M10-4; combat-death R1–R8, R30; I4, I8). GM only; everything is native Combat,
 * Combatant and Token documents plus a `buxaframework` flag that marks what Buxa created (R5: by tag, not by order).
 * - NPCs added from the Actors list join without a token ("not placed") and get a hidden, unlinked token when the
 *   GM places them. Placement is transactional: a failed combatant update removes the token it created (I8).
 * - Deleting an encounter also removes the tokens it placed (R30).
 *
 * deps: { docs: { createCombat(data), tokenData(actor, data) → object, createTokens(scene, data[]) → TokenDocument[],
 *                 deleteTokens(scene, ids), sceneOf(combat) }, defeatedStatus, logger }
 */
export const unplaced = (c) => !c.tokenId && c.actor?.type === "npc";
export const isPlayerActor = (actor) => actor?.type === "character" || actor?.hasPlayerOwner === true;

export function createEncounter({ docs, defeatedStatus, logger }) {
  const tag = (combat) => ({ buxaframework: { spawnedBy: combat.id } });

  /** A new encounter on the scene; `name` (a plan's) is used as is, else "Combat N". */
  function create(scene, names, word, name = null) {
    return docs.createCombat({ scene: scene?.id ?? null, active: true, name: name || encounterName(names, word) });
  }

  /** Tokens this encounter placed (by tag). */
  function spawned(combat) {
    const scene = docs.sceneOf(combat);
    return scene ? scene.tokens.filter((t) => t.flags?.buxaframework?.spawnedBy === combat.id).map((t) => t.id) : [];
  }

  async function remove(combat) {
    const ids = spawned(combat);
    const scene = docs.sceneOf(combat);
    if (ids.length && scene) await docs.deleteTokens(scene, ids);
    await combat.delete();
    return { removedTokens: ids.length };
  }

  const list = (combat) => combat.combatants.contents.map((c) => ({ actorId: c.actorId, tokenId: c.tokenId }));

  /** An actor from the Actors list (R2, R3): a character with a token here joins with it; an NPC joins unplaced. */
  async function addActor(combat, actor) {
    const isPC = isPlayerActor(actor);
    const scene = docs.sceneOf(combat);
    const token = isPC ? scene?.tokens.find((t) => t.actorLink && t.actorId === actor.id) ?? null : null;
    const why = canJoin(list(combat), { actorId: actor.id, isPC, tokenId: token?.id });
    if (why) return { ok: false, reason: why };
    const data = token
      ? { actorId: actor.id, tokenId: token.id, sceneId: scene.id, hidden: token.hidden }
      : { actorId: actor.id, hidden: !isPC };
    // Owner 2026-12-24: copies are told apart; the token placed later takes the same name.
    const name = isPC ? actor.name : copyName(actor.name, (combat.combatants.contents ?? [...combat.combatants]).map((c) => c.name));
    if (name !== actor.name) data.name = name;
    await combat.createEmbeddedDocuments("Combatant", [data]);
    return { ok: true, placed: Boolean(token) || isPC };
  }

  /** Selected tokens join as they are (R2, R5); a token already in, or a character already in, is skipped. */
  async function addTokens(combat, tokens) {
    const have = list(combat);
    const data = [];
    for (const t of tokens) {
      const who = { actorId: t.actorId, isPC: t.actorLink && isPlayerActor(t.actor), tokenId: t.id };
      if (canJoin([...have, ...data], who)) continue;
      data.push({ actorId: t.actorId, tokenId: t.id, sceneId: t.parent.id, hidden: t.hidden });
    }
    if (data.length) await combat.createEmbeddedDocuments("Combatant", data);
    return { ok: true, added: data.length, skipped: tokens.length - data.length };
  }

  /**
   * Places one NPC combatant at a canvas point (R4, R30): hidden, unlinked, on no other token, inside the scene.
   * grid: { size } · rect: scene rect · taken: [{ x, y, w, h }] → { ok, tokenId?, reason? }
   */
  async function place(combat, combatant, point, grid, rect, taken) {
    const scene = docs.sceneOf(combat);
    const actor = combatant.actor;
    if (!scene || !actor) return { ok: false, reason: "no-scene" };
    const size = { w: actor.prototypeToken?.width ?? 1, h: actor.prototypeToken?.height ?? 1 };
    const spot = placementSpot(point, size, grid, rect, taken);
    if (!spot) return { ok: false, reason: "blocked" };
    // Hidden, unless it came from a plan that did not hide it (owner 2026-11-14).
    const hidden = combatant.flags?.buxaframework?.reveal !== true;
    const data = await docs.tokenData(actor, { ...spot, hidden, actorLink: false, flags: tag(combat) });
    if (combatant._source?.name) data.name = combatant._source.name;
    const [token] = await docs.createTokens(scene, [data]);
    if (!token) return { ok: false, reason: "failed" };
    try {
      await combatant.update({ tokenId: token.id, sceneId: scene.id, hidden });
    } catch (error) {
      logger.error("placed token could not join its combatant; removing it", error);
      await docs.deleteTokens(scene, [token.id]).catch((e) => logger.error("placement rollback failed", e));
      return { ok: false, reason: "failed" };
    }
    return { ok: true, tokenId: token.id, rect: { ...spot, w: size.w * grid.size, h: size.h * grid.size } };
  }

  /** Revive (R8): HP above 0 first; clears Foundry's defeated state and Buxa's mark. */
  async function revive(combatant) {
    if (isDown(combatant.actor?.system?.attributes?.hp)) return { ok: false, reason: "still-down" };
    await combatant.update({ defeated: false, "flags.buxaframework.autoDefeated": false });
    await combatant.actor?.toggleStatusEffect?.(defeatedStatus, { overlay: true, active: false });
    return { ok: true };
  }

  /** Drag reorder (R7): initiative values that never collide. order: [{ id, initiative }] as shown. */
  async function reorder(combat, order, id, to) {
    const updates = reorderUpdates(order, id, to);
    if (updates.length) await combat.updateEmbeddedDocuments("Combatant", updates.map((u) => ({ _id: u.id, initiative: u.initiative })));
    return { ok: true, changed: updates.length };
  }

  return { create, remove, spawned, addActor, addTokens, place, revive, reorder };
}
