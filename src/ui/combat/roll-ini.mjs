import { esc } from "../../core/html.mjs";
/**
 * A player rolls initiative for a combatant of theirs. A summon a skill called is a copy: the player owns the token's
 * actor, not the actor it came from, and the server then refuses their update (live test 2026-12-23). For those the
 * player's own dice roll and reach the chat here, and the GM's client writes the number after checking it is theirs.
 * Same roll and message as Foundry's Combat#rollInitiative (client/documents/combat.mjs:388).
 * deps: { env, authority: { register(op, fn), request(op, payload) } | null } → roll(combat, combatant) → Promise
 */
export const INI_OP = "combat.initiative";

/** Whether the server lets this user write it themselves. */
export const writesItself = (combatant, user, actors) => user?.isGM === true || actors?.get?.(combatant?.actorId)?.testUserPermission?.(user, "OWNER") === true;

/** GM side: a sane number, for a combatant of the sender's that has none. */
export function mayWrite({ user, combatant, total }) {
  return Boolean(user && combatant?.actor?.testUserPermission?.(user, "OWNER") && typeof combatant.initiative !== "number" && Number.isFinite(total) && Math.abs(total) <= 9999);
}

export function createIniRoll({ env, authority = null }) {
  authority?.register?.(INI_OP, async ({ payload, senderId }) => {
    const combat = env.game.combats?.get(payload?.combat);
    const combatant = combat?.combatants.get(payload?.combatant);
    if (!mayWrite({ user: env.game.users.get(senderId), combatant, total: payload?.total })) throw new Error("not-allowed");
    await combat.updateEmbeddedDocuments("Combatant", [{ _id: combatant.id, initiative: payload.total }], { turnEvents: false });
    return { ok: true };
  });

  return async function roll(combat, combatant) {
    if (!authority || writesItself(combatant, env.game.user, env.game.actors)) return combat.rollInitiative([combatant.id]);
    const r = combatant.getInitiativeRoll();
    await r.evaluate();
    const res = await authority.request(INI_OP, { combat: combat.id, combatant: combatant.id, total: r.total });
    if (!res?.ok) throw new Error(`initiative not written: ${res?.reason ?? "no-gm"}`);
    const Message = env.CONFIG.ChatMessage.documentClass;
    await r.toMessage({
      speaker: Message.getSpeaker({ actor: combatant.actor, token: combatant.token, alias: combatant.name }),
      flavor: env.game.i18n.format("COMBAT.RollsInitiative", { name: esc(combatant.name) }), flags: { core: { initiativeRoll: true } }
    }, { messageMode: combatant.hidden ? "gm" : undefined });
    return combat;
  };
}
