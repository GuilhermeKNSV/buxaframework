import { MODULE_ID } from "../../data/module.mjs";

/*
 * "Show item" (owner 2026-12-05): right-click an item → its sheet card goes to chat for everyone.
 * The message stores only the item's uuid (flags.buxaframework.showItem = { schemaVersion, uuid }) and its name as
 * plain content; each client draws the card itself, so a GM's hidden lines never reach players (each sees what their
 * own sheet would show). An item that no longer exists keeps the stored name.
 * Verified V14: hook renderChatMessageHTML(message, html) (client/documents/chat-message.mjs:449);
 * foundry.utils.fromUuidSync resolves embedded items of world and token actors.
 */
export const SHOW_ITEM_VERSION = 1;

export function readShowItem(flags) {
  const f = flags?.[MODULE_ID]?.showItem;
  return f && f.schemaVersion === SHOW_ITEM_VERSION && typeof f.uuid === "string" && f.uuid ? { uuid: f.uuid } : null;
}

/** The sheet's context for a chat card: nothing to press (Use, Recharge, one roll, the evolution tabs). */
export function showItemContext(ctx) {
  return {
    ...ctx,
    actions: { ...(ctx.actions ?? {}), show: false },
    rolls: (ctx.rolls ?? []).map(({ pick: _pick, ...r }) => r),
    evoTab: null,
    warning: ""
  };
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Posts the card. item: the Item document, actor: who shows it (the speaker), card: the card as a player sees it
 * (saved in the message, so every client shows it even before it can draw its own view).
 */
export function postShowItem(env, item, actor = item.actor, card = null) {
  return env.ChatMessage.create({
    speaker: env.ChatMessage.getSpeaker(actor ? { actor } : {}),
    content: card ? `<div class="bxf bxf-showitem">${card}</div>` : `<p><b>${esc(item.name)}</b></p>`,
    flags: { [MODULE_ID]: { showItem: { schemaVersion: SHOW_ITEM_VERSION, uuid: item.uuid } } }
  });
}

/** deps: { env, contextOf(item) → item sheet context, template: path of item-sheet.hbs } */
export function installShowItem({ env, contextOf, template }) {
  env.Hooks.on("renderChatMessageHTML", (message, html) => {
    const p = readShowItem(message.flags);
    const box = p ? html.querySelector?.(".message-content") : null;
    if (!box) return;
    const item = env.foundry.utils.fromUuidSync(p.uuid);
    if (!item) return;
    Promise.resolve()
      .then(() => env.foundry.applications.handlebars.renderTemplate(template, showItemContext(contextOf(item))))
      .then((h) => { box.innerHTML = `<div class="bxf bxf-showitem">${h}</div>`; })
      .catch((e) => console.warn("Buxa | show item", e));
  });
}
