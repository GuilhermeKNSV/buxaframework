import { MODULE_ID } from "../../data/module.mjs";
import { doneBy } from "../../core/items/evolutions.mjs";
import { accept, readQuest, step } from "../../core/journal/quest.mjs";
import { isInternalFolder, isInternalJournal } from "../../core/journal/internal.mjs";
import { createBoardPage } from "./board-page.mjs";
import { createBracketPage } from "./bracket-page.mjs";
import { createImageView } from "./image-view.mjs";
import { createJournalActions } from "./journal-actions.mjs";
import { createJournalMenus } from "./journal-menus.mjs";
import { createJournalPage } from "./journal-page.mjs";
import { installJournalTab } from "./journal-tab.mjs";
import { installLinkPeek } from "./link-peek.mjs";
import { createMapPage } from "./map-page.mjs";
import { tickEvolutionQuests } from "./quest-evolutions.mjs";
import { createQuestPage } from "./quest-page.mjs";
import { createQuestPins } from "./quest-pins-ui.mjs";
import { createWritingView } from "./writing-view.mjs";

/**
 * Buxa's journals (board 126 A) at play time: the Journal tab in the sidebar, the page that opens beside it, and a Journal
 * sheet that opens that page (so a link, a map note or an item leads there too). Skill trees are journals of their own
 * that never show here (core/journal/internal.mjs).
 * An item linked to a journal opens it; a player who holds that item and can't see the journal yet asks the GM
 * ("journal.read": the GM checks they own the item, then lets them see the journal).
 * deps: { env, gateway, authority } → { JournalSheet, open(entryId, pageId?), openFromItem(item, uuid), isHidden }
 */
export function setupJournal({ env, gateway, authority = null }) {
  const { applications } = env.foundry;
  const isHidden = (doc) => isInternalJournal(doc) || isInternalFolder(doc);
  const act = createJournalActions({ env, gateway });
  // Board 99: players' quest clicks (accept, advance) and board actions go through the GM.
  const ask = async (entry, payload) => {
    const res = await authority?.request?.("journal.act", { uuid: entry.uuid, ...payload }).catch(() => null);
    return { ok: res?.ok === true };
  };
  let Page = null;
  const open = (entryId, page = null) => Page.open(entryId, page);
  const app = () => applications.instances.get("bxf-journal") ?? null;
  const menus = createJournalMenus({ env, act, open });
  const pins = createQuestPins({ env, open });
  const quest = createQuestPage({ env, gateway, act, menus, ask, pins });
  const views = {
    writing: createWritingView({ env, gateway, act, menus }), image: createImageView({ env, act, menus }), quest,
    map: createMapPage({ env, gateway, act, menus, open }), tournament: createBracketPage({ env, gateway, act, menus }),
    board: createBoardPage({ env, gateway, act, menus, ask, open, rewardName: quest.rewardName })
  };
  const tab = installJournalTab({ env, act, menus, open, current: () => (app()?.rendered ? app().current : null) });
  Page = createJournalPage(applications, { env, act, menus, views, onMove: (entry) => { tab.redraw(); if (entry) readQuests(entry).catch(() => {}); } });
  env.Hooks.once("ready", () => { pins.mount(); installLinkPeek({ env, act }); act.startSeen().catch(() => {}); });

  const Base = applications.sheets.journal.JournalEntrySheet;
  class BuxaJournalSheet extends Base {
    /** Opening a journal opens its page beside the sidebar (skill trees keep Foundry's sheet). */
    render(options, _options) {
      if (isHidden(this.document) || this.document.pack) return super.render(options, _options);
      open(this.document.id, _options?.pageId ?? options?.pageId ?? null);
      return Promise.resolve(this);
    }
  }

  // Owner 2026-11-29: opening a journal ticks the player's evolution quests that ask to read it.
  const readQuests = async (entry) => {
    if (env.game.user.isGM) return;
    await tickEvolutionQuests((env.game.actors?.contents ?? []).filter((a) => a.isOwner && a.type === "character"), (q) => doneBy(q) === "read" && q.read === entry.uuid);
  };

  // The open page follows changes (a revealed fog cell, a new winner) on every client.
  for (const h of ["updateJournalEntry", "deleteJournalEntry"]) env.Hooks.on(h, (e) => app()?.refresh(e.id));
  for (const h of ["createJournalEntryPage", "updateJournalEntryPage", "deleteJournalEntryPage"]) env.Hooks.on(h, (p) => app()?.refresh(p.parent?.id));

  // GM side: a player's quest click (accept; tick / count when the quest lets players advance) and board actions.
  authority?.register?.("journal.act", async ({ payload, senderId }) => {
    const user = env.game.users.get(senderId);
    const entry = await env.foundry.utils.fromUuid(payload.uuid);
    if (!user || !entry || !entry.testUserPermission(user, "OBSERVER")) throw new Error("not-allowed");
    const j = entry._source?.flags?.[MODULE_ID]?.journal;
    if (j?.type === "quest") {
      const q = readQuest(j.quest);
      let next;
      if (payload.action === "accept") next = accept(q, user.id);
      else if (payload.action === "step") {
        const o = q.objectives.find((x) => x.id === payload.id);
        const mine = q.acceptBy === "party" ? q.accepted.length > 0 : q.accepted.includes(user.id);
        if (q.advance !== "players" || !mine || q.status !== "accepted" || !o || o.hidden) throw new Error("not-allowed");
        next = step(q, payload.id, Math.sign(Number(payload.delta)) || 1);
      } else throw new Error("not-allowed");
      await entry.update({ [`flags.${MODULE_ID}.journal.quest`]: next });
      return { ok: true };
    }
    if (j?.type === "board") return views.board.handle(entry, user, payload);
    throw new Error("not-allowed");
  });

  // GM side: a player who owns an item linked to a journal may see that journal (as an observer).
  authority?.register?.("journal.read", async ({ payload, senderId }) => {
    const user = env.game.users.get(senderId);
    const item = await env.foundry.utils.fromUuid(payload.itemUuid);
    const entry = await env.foundry.utils.fromUuid(payload.journalUuid);
    const linked = item?._source?.flags?.[MODULE_ID]?.item?.roleplay?.journal === payload.journalUuid;
    if (!user || !item || !entry || !linked || !item.testUserPermission(user, "OWNER")) throw new Error("not-allowed");
    if (!entry.testUserPermission(user, "OBSERVER")) await entry.update({ [`ownership.${user.id}`]: 2 });
    return { ok: true };
  });

  async function openFromItem(item, uuid) {
    let entry = await env.foundry.utils.fromUuid(uuid);
    if (!entry) return env.ui.notifications?.warn(env.game.i18n.localize("BUXA.Jr.Missing"));
    if (!entry.visible && authority) {
      const res = await authority.request("journal.read", { itemUuid: item.uuid, journalUuid: uuid });
      if (!res?.ok) return env.ui.notifications?.warn(env.game.i18n.localize("BUXA.Jr.NoAccess"));
      entry = await env.foundry.utils.fromUuid(uuid);
    }
    return open(entry.id);
  }

  return { JournalSheet: BuxaJournalSheet, open, openFromItem, isHidden };
}
