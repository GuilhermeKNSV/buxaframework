import { MODULE_ID } from "../../data/module.mjs";
import { evolutionService } from "../evolutions/evolution-service.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { readProgress, questProgress } from "../../core/items/evolutions.mjs";
import { createCodexClass } from "./codex.mjs";
import { createMapView } from "./map-view.mjs";
import { createBracketView } from "./bracket-view.mjs";
import { createQuestView } from "./quest-view.mjs";
import { createQuestPins } from "./quest-pins-ui.mjs";
import { createBoardView } from "./board-view.mjs";
import { readQuest, accept, step } from "../../core/journal/quest.mjs";

/**
 * The Journal codex (board 96 A) at play time: the codex window, a Journal sheet that opens it (so opening any
 * journal from the sidebar, a link or an item lands in the codex), and a "Codex" button on the Journal sidebar.
 * Skill trees keep their own journals (their folder and flag stay out of the codex).
 * An item linked to a journal opens it; a player who holds that item and can't see the journal yet asks the GM
 * ("journal.read": the GM checks they own the item, then lets them see the journal).
 * deps: { env, gateway, BuxaAppMixin, authority } → { Codex, JournalSheet, open(entryId), openFromItem(item, uuid) }
 */
export function setupJournal({ env, gateway, BuxaAppMixin, authority = null }) {
  const { applications } = env.foundry;
  const isHidden = (doc) => doc?._source?.flags?.[MODULE_ID]?.tree !== undefined || doc?.getFlag?.(MODULE_ID, "treesFolder") === true || doc?.folder?.getFlag?.(MODULE_ID, "treesFolder") === true;
  let Codex = null;
  const open = (entryId = null) => Codex.open(entryId);
  // Board 99: players' quest clicks (accept, advance) and board actions go through the GM.
  const act = async (entry, payload) => {
    if (entry.isOwner) return { ok: false };
    const res = await authority?.request?.("journal.act", { uuid: entry.uuid, ...payload }).catch(() => null);
    return { ok: res?.ok === true };
  };
  const pins = createQuestPins({ env, open: (id) => open(id) });
  const views = {
    map: createMapView({ env, gateway }), tournament: createBracketView({ env, gateway }),
    quest: createQuestView({ env, gateway, act, pins }),
    board: createBoardView({ env, gateway, act, open: (id) => open(id) })
  };
  Codex = createCodexClass(applications, BuxaAppMixin, { env, gateway, views, isHidden });
  env.Hooks.once("ready", () => pins.mount());

  const Base = applications.sheets.journal.JournalEntrySheet;
  class BuxaJournalSheet extends Base {
    /** Opening a journal opens the codex at it (skill tree journals keep Foundry's sheet). */
    render(options, _options) {
      if (isHidden(this.document)) return super.render(options, _options);
      open(this.document.id);
      return Promise.resolve(this);
    }
  }

  env.Hooks.on("renderJournalDirectory", (_app, html) => {
    const root = html instanceof HTMLElement ? html : html?.[0];
    const actions = root?.querySelector(".header-actions, .directory-header .action-buttons");
    if (!actions || actions.querySelector("[data-bxf-codex]")) return;
    const b = env.document.createElement("button");
    b.type = "button";
    b.dataset.bxfCodex = "1";
    b.className = "bxf-codex-open";
    b.innerHTML = `<i class="fa-solid fa-book-open" inert></i> ${env.game.i18n.localize("BUXA.Jr.Title")}`;
    b.addEventListener("click", () => open());
    actions.append(b);
  });

  // Owner 2026-11-29: opening a journal ticks the player's evolution quests that ask to read it.
  env.Hooks.on("renderApplicationV2", (app) => {
    if (app?.id !== "bxf-codex" || env.game.user.isGM || !app.current) return;
    const entry = env.game.journal?.get(app.current);
    if (entry) readQuests(entry).catch(() => {});
  });
  async function readQuests(entry) {
    const progress = evolutionService()?.progress;
    if (!progress) return;
    for (const actor of (env.game.actors?.contents ?? []).filter((a) => a.isOwner && a.type === "character")) {
      for (const item of actor.items) {
        const rules = readItemRules(item._source?.flags?.[MODULE_ID]?.item);
        const p = readProgress(item._source?.flags?.[MODULE_ID]?.evolution);
        for (const evo of rules?.evolutions ?? []) for (const q of evo.quests) {
          if (q.read === entry.uuid && questProgress(q, p, evo.id).value < 1) await progress.set(item, evo.id, q.id, 1);
        }
      }
    }
  }

  // The open journal follows changes (a revealed fog cell, a new winner) on every client.
  env.Hooks.on("updateJournalEntry", (e) => { const app = applications.instances.get("bxf-codex"); if (app?.rendered && app.current === e.id) app.render(); });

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

  return { Codex, JournalSheet: BuxaJournalSheet, open, openFromItem, isHidden };
}
