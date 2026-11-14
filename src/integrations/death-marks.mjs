/**
 * Death marks (owner 2026-11-14): with the world switch "deathMarks" off (default), the dnd5e / Foundry markers on a
 * wounded or dead creature are not used: dnd5e's Bloodied effect (and its floating "+(Bloodied)" text) and its
 * automatic Dead / Unconscious effect are never created, and a kill clears any already there. Buxa's own corpse look
 * shows death instead. Nothing in the dnd5e settings is changed.
 *
 * isMark(effect data) → true for dnd5e's Bloodied or automatic downed effects.
 * deps: { env, enabled() → true when the marks are wanted }
 */
export const isMark = (e) => {
  const statuses = [...(e?.statuses ?? [])];
  return statuses.includes("bloodied") || e?.flags?.dnd5e?.autoDowned === true;
};

export function installDeathMarks({ env, enabled }) {
  // Returning false from a pre-create hook stops the creation on the client that asked for it.
  env.Hooks.on("preCreateActiveEffect", (effect, data) => {
    if (enabled()) return true;
    return !(isMark(effect) || isMark(data));
  });
  return {
    /** The marks on an actor (and Foundry's defeated status) go; used by the kill. */
    async clear(actor, defeatedStatus) {
      if (!actor || enabled()) return;
      const ids = actor.effects.filter((e) => isMark(e) || (defeatedStatus && e.statuses?.has?.(defeatedStatus))).map((e) => e.id);
      if (ids.length) await actor.deleteEmbeddedDocuments("ActiveEffect", ids).catch(() => {});
    }
  };
}
