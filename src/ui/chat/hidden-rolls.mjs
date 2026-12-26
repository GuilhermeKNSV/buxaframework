import { MODULE_ID } from "../../data/module.mjs";
import { normalizeHideRolls, toggleHide, pickHidden, unpickHidden, isRollMessage, asksPlayers, shouldHide, HIDE_KINDS } from "../../core/chat/hidden-rolls.mjs";
import { readNpc } from "../../core/npc/npc.mjs";
import { notices } from "../base/notices.mjs";

/**
 * Hide rolls (owner 2026-12-02): the GM drawer's switches (NPCs, mobs, bosses, summons, picked actors, every GM roll,
 * every player roll). A roll or item use matching them is marked hidden when it is posted (flag `hiddenRoll`, written
 * by the poster's own client), so switching off later reveals nothing. Players other than its author see the card as
 * "???" with only the speaker's name; the GM sees it whole with a "Hidden from players" mark. Spoken chat is never
 * hidden. The message's data still reaches every client (Foundry sends it to everyone who may see it); this hides it
 * on screen, it is not a secret against someone reading the browser's memory.
 * Hooks: preCreateChatMessage (client/documents/chat-message.mjs), renderChatMessageHTML (V14, chat-message.mjs:449).
 * deps: { env, registry } → drawer API { state(), toggle(key), pick(), unpick(uuid) }
 */
export function setupHiddenRolls({ env, registry }) {
  const L = (k) => env.game.i18n.localize(k);
  const get = () => normalizeHideRolls(registry.get("hideRolls")).value;
  const save = (v) => registry.set("hideRolls", v);

  env.Hooks.on("preCreateChatMessage", (message, data, _options, userId) => {
    if (userId !== env.game.user.id) return;
    const content = data.content ?? message.content;
    const flavor = data.flavor ?? message.flavor;
    // A card asking players for a saving throw stays visible (its dice rolls are separate messages, still hidden).
    if (asksPlayers(content) && !(message.rolls?.length)) return;
    if (!isRollMessage({ rolls: message.rolls?.length ?? 0, content, flavor, dnd5e: Boolean(data.flags?.dnd5e ?? message.flags?.dnd5e) })) return;
    const sp = message.speaker ?? data.speaker ?? {};
    const actor = env.CONFIG.ChatMessage.documentClass.getSpeakerActor?.(sp) ?? (sp.actor ? env.game.actors.get(sp.actor) : null);
    const base = sp.actor ? env.game.actors.get(sp.actor) : null;
    const hide = shouldHide(get(), {
      authorIsGM: env.game.user.isGM, actorUuids: [actor?.uuid, base?.uuid].filter(Boolean),
      actorType: actor?.type, npcKind: readNpc(actor?._source?.flags?.[MODULE_ID]?.npc).kind
    });
    if (hide) message.updateSource({ [`flags.${MODULE_ID}.hiddenRoll`]: true });
  });

  env.Hooks.on("renderChatMessageHTML", (message, html) => {
    if (message.flags?.[MODULE_ID]?.hiddenRoll !== true || !html?.querySelector) return;
    if (env.game.user.isGM) {
      html.classList.add("bxf-hidden-roll--gm");
      const tag = env.document.createElement("span");
      tag.className = "bxf-hidden-roll__tag";
      tag.textContent = L("BUXA.Hide.Tag");
      html.querySelector(".message-header")?.append(tag);
      return;
    }
    // The author still sees their own roll.
    if (message.author?.id === env.game.user.id) return;
    const sender = html.querySelector(".message-sender")?.outerHTML ?? "";
    html.classList.add("bxf-hidden-roll");
    html.innerHTML = `<header class="message-header flexrow">${sender}<span class="message-metadata" hidden></span></header><div class="message-content"><p class="bxf-hidden-roll__q">???</p></div>`;
    // dnd5e draws its own card into .message-content after this hook (dnd5e.mjs, ChatMessageDataModel render), result
    // and all: the card of a hidden roll takes nothing more. (It also wants .message-metadata for its menu.)
    Object.defineProperty(html.querySelector(".message-content"), "innerHTML", { get: () => "", set: () => {} });
  });

  return {
    state: () => { const v = get(); return { kinds: HIDE_KINDS.map((k) => ({ key: `kind:${k}`, on: v.kinds.includes(k), label: L(`BUXA.Hide.Kind.${k}`) })), gm: v.gm, players: v.players, actors: v.actors.map((u) => ({ uuid: u, name: env.fromUuidSync?.(u)?.name ?? u })) }; },
    toggle: (key) => save(toggleHide(get(), key)),
    async pick() {
      const uuids = [...new Set((env.canvas?.tokens?.controlled ?? []).map((t) => env.game.actors.get(t.document?.actorId)?.uuid ?? t.actor?.uuid).filter(Boolean))];
      if (!uuids.length) return notices.warn(L("BUXA.Gm.NoSelection"));
      return save(pickHidden(get(), uuids));
    },
    unpick: (uuid) => save(unpickHidden(get(), uuid))
  };
}
