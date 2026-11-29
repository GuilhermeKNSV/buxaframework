import { MODULE_ID } from "../../data/module.mjs";
import { createCodexClass } from "./codex.mjs";
import { createMapView } from "./map-view.mjs";
import { createBracketView } from "./bracket-view.mjs";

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
  const views = { map: createMapView({ env, gateway }), tournament: createBracketView({ env, gateway }) };
  const Codex = createCodexClass(applications, BuxaAppMixin, { env, gateway, views, isHidden });
  const open = (entryId = null) => Codex.open(entryId);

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

  // The open journal follows changes (a revealed fog cell, a new winner) on every client.
  env.Hooks.on("updateJournalEntry", (e) => { const app = applications.instances.get("bxf-codex"); if (app?.rendered && app.current === e.id) app.render(); });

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
