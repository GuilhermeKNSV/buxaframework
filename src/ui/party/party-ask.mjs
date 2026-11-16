import { MODULE_ID } from "../../data/module.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { AuthorityRejection } from "../../services/authority.mjs";
import { notices } from "../base/notices.mjs";

/**
 * "Ask to use" (board 64, advanced People subtab): a player asks to use something an NPC offers (a healer's healing
 * skill). The request goes to the GM (authority relay, checked there), and lands as a GM-only chat card with Allow and
 * Deny. Allow uses it as that NPC (its dice and its card, as when the NPC uses it); the player is told either way.
 * Hook: renderChatMessageHTML(message, html) (V14, see foundry-api-notes).
 * deps: { env, party (services/party), authority, itemUse }
 */
export function setupPartyAsk({ env, party, authority, itemUse }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const esc = env.foundry.utils.escapeHTML ?? ((x) => String(x));
  const fromUuid = (u) => env.foundry.utils.fromUuidSync?.(u) ?? null;
  const CM = () => env.CONFIG.ChatMessage.documentClass;
  const offered = (npcUuid, itemUuid) => party.read().subtabs.some((s) => s.kind === "advanced" && s.rows.some((r) => r.actor === npcUuid && r.slots.includes(itemUuid)));
  const gmIds = () => CM().getWhisperRecipients("GM").map((u) => u.id);

  /** On the GM: check the request and post the card for the GMs. */
  authority?.register("party.ask", async ({ payload, senderId }) => {
    const user = env.game.users.get(senderId);
    const npc = fromUuid(payload.npcUuid);
    const item = fromUuid(payload.itemUuid);
    const who = fromUuid(payload.requesterUuid);
    if (!user || !npc || !item || !who) throw new AuthorityRejection("missing");
    if (item.parent !== npc || !offered(npc.uuid, item.uuid)) throw new AuthorityRejection("not-offered");
    if (!who.testUserPermission(user, "OWNER")) throw new AuthorityRejection("not-allowed");
    await CM().create({
      content: `<div class="bxf-pask"><img src="${esc(item.img)}" alt=""><p>${F("BUXA.PartyPeople.Ask.Card", { who: esc(who.name), npc: esc(npc.name), item: esc(item.name) })}</p><span class="bxf-pask__acts"><button type="button" class="bxf-btn bxf-btn--primary" data-bxf-party-ask="allow">${L("BUXA.PartyPeople.Ask.Allow")}</button><button type="button" class="bxf-btn" data-bxf-party-ask="deny">${L("BUXA.PartyPeople.Ask.Deny")}</button></span></div>`,
      speaker: { alias: who.name }, whisper: gmIds(),
      flags: { [MODULE_ID]: { partyAsk: { npc: npc.uuid, item: item.uuid, requester: who.uuid, user: user.id, state: "open" } } }
    });
    return { ok: true };
  });

  /** A player asks (from the People tab). */
  async function ask(npcUuid, itemUuid) {
    const me = env.game.user?.character;
    if (!me) return notices.warn(L("BUXA.PartyPeople.Ask.NoCharacter"));
    const r = await authority.request("party.ask", { npcUuid, itemUuid, requesterUuid: me.uuid });
    if (r.ok) notices.info(L("BUXA.PartyPeople.Ask.Sent"));
    else notices.warn(L(r.error === "NO_GM" || r.error === "no-gm" ? "BUXA.PartyPeople.Ask.NoGm" : "BUXA.PartyPeople.Ask.Failed"));
  }

  const tell = (userId, text) => CM().create({ content: `<p class="bxf-pask__say">${text}</p>`, whisper: [userId], speaker: { alias: L("BUXA.TreeChat.Gm") } }).catch(() => null);

  env.Hooks.on("renderChatMessageHTML", (message, html) => {
    const a = message.flags?.[MODULE_ID]?.partyAsk;
    const acts = html?.querySelector?.(".bxf-pask__acts");
    if (!a || !acts) return;
    if (!env.game.user.isGM || a.state !== "open") {
      acts.innerHTML = a.state === "open" ? "" : `<em class="bxf-pask__state is-${a.state}">${L(`BUXA.PartyPeople.Ask.${a.state === "allowed" ? "Allowed" : "Denied"}`)}</em>`;
      return;
    }
    acts.addEventListener("click", async (e) => {
      const choice = e.target.closest("[data-bxf-party-ask]")?.dataset.bxfPartyAsk;
      if (!choice) return;
      for (const b of acts.querySelectorAll("button")) b.disabled = true;
      const item = fromUuid(a.item);
      const npc = fromUuid(a.npc);
      const who = fromUuid(a.requester);
      const names = { npc: esc(npc?.name ?? "?"), item: esc(item?.name ?? "?"), who: esc(who?.name ?? "?") };
      if (choice === "allow") {
        const rules = item ? readItemRules(item._source?.flags?.[MODULE_ID]?.item) : null;
        const r = rules ? await itemUse.use(item, rules) : { ok: false };
        if (!r?.ok) { notices.warn(L("BUXA.PartyPeople.Ask.CannotUse")); for (const b of acts.querySelectorAll("button")) b.disabled = false; return; }
        await tell(a.user, F("BUXA.PartyPeople.Ask.ToldYes", names));
      } else await tell(a.user, F("BUXA.PartyPeople.Ask.ToldNo", names));
      await message.update({ [`flags.${MODULE_ID}.partyAsk.state`]: choice === "allow" ? "allowed" : "denied" });
    }, { once: false });
  });

  return { ask };
}
