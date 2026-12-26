import { MODULE_ID } from "../../data/module.mjs";
import { fightOf as fightIn } from "../../core/combat/fight.mjs";
import { createDnaLive } from "../../services/dna-live.mjs";
import { esc } from "../../core/html.mjs";

/**
 * Special rules of DNA at the table (owner 2026-12-22): wires services/dna-live to item use, turns, health and
 * resources. Uses are counted by the client that used it; turns and awakenings by the active GM (one writer).
 * deps: { env, gateway, itemUse, progression }
 */
export function setupDnaSpecial({ env, gateway, itemUse, progression }) {
  const { game, Hooks } = env;
  const get = (actor, id) => progression.state(actor).resources?.find((r) => r.id === id) ?? null;
  const live = createDnaLive({
    gateway, moduleId: MODULE_ID, fightOf: (a) => fightIn(game.combats, a),
    resources: { get, change: async (actor, id, delta) => { const r = get(actor, id); return r ? progression.editResource(actor, id, "value", Math.max(0, Math.min(r.max, r.value + delta))) : { ok: false }; } },
    hpId: () => (game.settings.get(MODULE_ID, "progression")?.resources ?? []).find((r) => r.link === "hp")?.id ?? null,
    say: (actor, key, data) => env.ChatMessage?.create?.({ speaker: env.ChatMessage.getSpeaker?.({ actor }), content: `<p class="bxf-fx-chat">${esc(game.i18n.format(`BUXA.Plus.Chat.${key}`, data))}</p>` })?.catch?.(() => null)
  });
  const failed = (e) => console.error("Buxa | DNA rule failed", e);
  progression.addBonusSource?.((actor) => live.source(actor));

  itemUse.addAfterUse(async (item, rules, _group, ctx) => { if (item.actor && ctx?.act?.kind !== "repeat" && rules?.kind !== "passive") await live.used(item.actor); });
  Hooks.on(`${MODULE_ID}.combatTurn`, ({ combat, start, end }) => {
    if (!game.user.isActiveGM) return;
    const actorOf = (id) => (id ? combat.combatants.get(id)?.actor : null);
    const ended = actorOf(end), started = actorOf(start);
    (ended ? live.turnEnded(ended) : Promise.resolve()).then(() => (started ? live.check(started) : null)).catch(failed);
  });
  Hooks.on("deleteCombat", (combat) => {
    if (!game.user.isActiveGM) return;
    for (const actor of new Set([...(combat.combatants ?? [])].map((c) => c.actor).filter(Boolean))) live.fightOver(actor).catch(failed);
  });
  Hooks.on("updateActor", (actor, changes) => {
    if (game.user.isActiveGM && (changes.system !== undefined || changes.flags?.[MODULE_ID]?.resources !== undefined)) live.check(actor).catch(failed);
  });
  return live;
}
