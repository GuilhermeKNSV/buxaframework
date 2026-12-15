import { deadUnderUpdates } from "../core/tokens/dead-under.mjs";

/**
 * Owner 2026-12-14: dead tokens sink under the living ones. Run by the active GM whenever a token may have died
 * (defeated status, a defeated combatant) or a token was added or brought forward; one write per scene.
 */
export function installDeadUnder({ env }) {
  const C = () => env.CONFIG.specialStatusEffects.DEFEATED;
  const isDead = (t) => Boolean(t.actor?.statuses?.has?.(C()) || t.hasStatusEffect?.(C()) || t.combatant?.isDefeated);
  let timer = null;
  const pending = new Set();
  const run = async () => {
    timer = null;
    const ids = [...pending];
    pending.clear();
    for (const id of ids) {
      const scene = env.game.scenes.get(id);
      if (!scene || !env.game.user?.isActiveGM) continue;
      const updates = deadUnderUpdates(scene.tokens.map((t) => ({ id: t.id, sort: t.sort ?? 0, dead: isDead(t) })));
      if (updates.length) await scene.updateEmbeddedDocuments("Token", updates, { buxa: { via: "dead-under" } }).catch((e) => console.error("Buxa | dead tokens to the back", e));
    }
  };
  /** A short wait gathers the many hooks of one death (status, combatant, token) into one write. */
  const check = (scene) => {
    if (!scene?.tokens || !env.game.user?.isActiveGM) return;
    pending.add(scene.id);
    timer ??= env.setTimeout(run, 150);
  };
  const scenesOf = (actor) => (actor ? env.game.scenes.filter((s) => s.tokens.some((t) => t.actor === actor || (t.actorLink && t.actorId === actor.id))) : []);
  const fx = (e) => { if (e.parent?.documentName === "Actor") for (const s of scenesOf(e.parent)) check(s); };
  env.Hooks.on("createActiveEffect", fx);
  env.Hooks.on("deleteActiveEffect", fx);
  env.Hooks.on("updateCombatant", (c, changed) => { if ("defeated" in (changed ?? {})) check(c.token?.parent); });
  env.Hooks.on("createToken", (t) => check(t.parent));
  env.Hooks.on("updateToken", (t, changed, options) => { if ("sort" in (changed ?? {}) && options?.buxa?.via !== "dead-under") check(t.parent); });
  env.Hooks.on("canvasReady", (canvas) => check(canvas?.scene));
}
