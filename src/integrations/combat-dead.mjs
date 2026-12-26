import { stepBack } from "../core/combat/turns.mjs";

/**
 * Dead and gone creatures in a fight (owner 2026-12-24: "dead mobs break the tracker"). Three faults of Foundry 14.369:
 * - "Skip defeated" is off by default, so Next walks onto every corpse, Previous always does, and "who's next" names one.
 *   Buxa's fights always skip them, in both directions.
 * - Combat._onDeleteTokens compares `combat.scene` (a Scene) with a scene id, so a fight on a scene never loses the
 *   combatant of a deleted token: the row stays, falls back to the world actor (alive) and keeps getting turns.
 * - Combatant._preDeleteOperation reads `this.turn` on the class, so removing whoever acts can land on a corpse, or on
 *   nobody when they were last in the order: their turn is passed first, however they are removed.
 * - Every combatant update carries the turn as it was when it was sent. Several mobs dying at once (one of them acting)
 *   put the turn back on the corpse: updates that leave initiative alone cannot reorder anyone, so they carry none.
 * The active GM takes out who has no token any more; someone who only went to another scene (same token id, a token
 * pasted there, a linked character's token) keeps its place in the fight.
 */
export function buxaCombat(Base, { Hooks }) {
  return class BuxaCombat extends Base {
    get settings() { return Object.create(super.settings, { skipDefeated: { value: true, enumerable: true } }); }

    async previousTurn() {
      const to = stepBack({ round: this.round, turn: this.turn }, this.turns.map((c) => c.isDefeated));
      if (!to) return super.previousTurn();
      const data = { round: to.round, turn: to.turn };
      const options = { direction: -1, worldTime: { delta: this.getTimeDelta(this.round, this.turn, to.round, to.turn) } };
      Hooks.callAll(to.round === this.round ? "combatTurn" : "combatRound", this, data, options);
      await this.update(data, options);
      return this;
    }
  };
}

/** The turn goes on, to someone who stays, while one of `ids` has it. */
export async function passFrom(combat, ids) {
  if (!combat?.started || !combat.turns.some((c) => !ids.includes(c.id) && !c.isDefeated)) return;
  for (let i = 0; ids.includes(combat.combatant?.id) && i < combat.turns.length; i++) await combat.nextTurn();
}

export function buxaCombatant(Base) {
  return class BuxaCombatant extends Base {
    static async _preDeleteOperation(documents, operation, user) {
      if (user?.isGM) await passFrom(operation.parent, operation.ids ?? []);
      return super._preDeleteOperation(documents, operation, user);
    }
    static async _preUpdateOperation(documents, operation, user) {
      if (operation.combatTurn === undefined && !(operation.updates ?? []).some((u) => "initiative" in u)) operation.combatTurn = null;
      return super._preUpdateOperation(documents, operation, user);
    }
    /** dnd5e writes the recovery to `this.actor` without looking: one whose token is gone broke it for everyone after. */
    async recoverCombatUses(...args) { return this.actor ? super.recoverCombatUses?.(...args) : undefined; }
  };
}

/** Combatants whose token was on a scene that still exists and is not there any more. */
export const withoutToken = (combat, scenes) => [...(combat?.combatants ?? [])].filter((c) => {
  const scene = c.tokenId && c.sceneId ? scenes.get(c.sceneId) : null;
  return Boolean(scene) && !scene.tokens.has(c.tokenId);
});

/** Where a combatant's token went: { sceneId, tokenId } | null. moved: Map(old token id → { sceneId, tokenId }) */
export function whereNow(c, scenes, moved = new Map()) {
  const told = moved.get(c.tokenId);
  if (told && scenes.get(told.sceneId)?.tokens.has(told.tokenId)) return told;
  for (const s of scenes) if (s.id !== c.sceneId && s.tokens.has(c.tokenId)) return { sceneId: s.id, tokenId: c.tokenId };
  // Only a linked actor is the same creature wherever its token stands; another token of a mob is another mob.
  if (scenes.get(c.sceneId)?.tokens.some((t) => t.actorLink && t.actorId === c.actorId)) return null;
  for (const s of scenes) { const t = s.tokens.find((x) => x.actorLink && x.actorId === c.actorId); if (t) return { sceneId: s.id, tokenId: t.id }; }
  return null;
}

export function installCombatDead({ env, logger, wait = 60 }) {
  env.CONFIG.Combat.documentClass = buxaCombat(env.CONFIG.Combat.documentClass, env);
  if (env.CONFIG.Combatant?.documentClass) env.CONFIG.Combatant.documentClass = buxaCombatant(env.CONFIG.Combatant.documentClass);
  const isGM = () => env.game?.user?.isActiveGM === true;
  const moved = new Map();
  let timer = null;

  async function tidy(combat) {
    const gone = withoutToken(combat, env.game.scenes);
    if (!gone.length) return;
    const back = [];
    const out = [];
    for (const c of gone) { const to = whereNow(c, env.game.scenes, moved); if (to) back.push({ _id: c.id, ...to }); else out.push(c.id); }
    if (back.length) await combat.updateEmbeddedDocuments("Combatant", back, { turnEvents: false });
    if (!out.length) return;
    const ids = out.filter((id) => combat.combatants.has(id));
    if (ids.length) await combat.deleteEmbeddedDocuments("Combatant", ids);
  }
  async function run() {
    timer = null;
    if (!isGM()) return;
    for (const combat of env.game.combats?.contents ?? []) {
      try { await tidy(combat); } catch (error) { logger.error("a fight could not drop who left", error); }
    }
    moved.clear();
  }
  const soon = () => { timer ??= env.setTimeout(run, wait); };

  env.Hooks.on("deleteToken", (token, options) => {
    if (!isGM()) return;
    const to = /^Scene\.([^.]+)\.Token\.([^.]+)$/.exec(options?.replacements?.[token.id] ?? "");
    if (to) moved.set(token.id, { sceneId: to[1], tokenId: to[2] });
    soon();
  });
  // Fights saved before this still carry rows of tokens long gone.
  env.Hooks.once("ready", soon);
  return { run };
}
