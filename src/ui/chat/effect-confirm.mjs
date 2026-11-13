import { MODULE_ID } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { effectLine } from "./use-card.mjs";

/**
 * GM confirmation of effects used on someone else (owner 2026-11-12; vision pillar 3): the use card shows the
 * effect as "Waiting for the GM" with Apply / Missed. Only the GM sees the buttons. Apply lands the effect (its
 * "when applied" amounts are rolled then); Missed settles it without effect. Either way the card line is
 * rewritten with the result and the entry is marked settled, so it can never be applied twice.
 * Hook: renderChatMessageHTML(message, html) (client/documents/chat-message.mjs:449, V14).
 */
export function wireEffectConfirm({ env, effects }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const busy = new Set();

  async function settle(message, id, apply) {
    const key = `${message.id}:${id}`;
    if (busy.has(key)) return;
    const pending = message.flags?.[MODULE_ID]?.pending ?? [];
    const entry = pending.find((p) => p.id === id);
    if (!entry || entry.done) return notices.warn(L("BUXA.Use.FxStale"));
    busy.add(key);
    // Unlocked again only when nothing landed or the card was marked done; if an applied effect could not be
    // written on the card, the button stays locked so Apply can never land twice.
    let unlock = true;
    try {
      const res = apply ? await effects.confirm(entry) : { ok: true, dismissed: true };
      if (apply && !res.ok) return notices.warn(L(`BUXA.FxChip.Why.${res.reason}`) || res.reason);
      const line = res.dismissed ? effectLine({ dismissed: true, name: entry.name, targetName: entry.targetName }, L, F)
        : effectLine({ ...res, targetName: entry.targetName }, L, F);
      // The card is the message content, or the flavor of a rolled item's message.
      const field = String(message.flavor ?? "").includes(`data-fx-pending="${id}"`) ? "flavor" : "content";
      const tpl = env.document.createElement("template");
      tpl.innerHTML = message[field] ?? "";
      tpl.content.querySelector(`[data-fx-pending="${CSS.escape(id)}"]`)?.replaceWith(env.document.createRange().createContextualFragment(line));
      try {
        await message.update({
          [field]: tpl.innerHTML,
          [`flags.${MODULE_ID}.pending`]: pending.map((p) => (p.id === id ? { ...p, done: true } : p))
        });
      } catch (error) {
        if (apply) unlock = false;
        console.error("Buxa | effect card could not be updated", error);
      }
    } finally {
      if (unlock) busy.delete(key);
    }
  }

  env.Hooks.on("renderChatMessageHTML", (message, html) => {
    const buttons = html.querySelectorAll?.(".bxf-usecard__gm");
    if (!buttons?.length) return;
    if (env.game.user.isGM !== true) { for (const b of buttons) b.remove(); return; }
    html.addEventListener("click", (e) => {
      const ok = e.target.closest?.("[data-fx-confirm]");
      const no = e.target.closest?.("[data-fx-dismiss]");
      if (ok) settle(message, ok.dataset.fxConfirm, true);
      else if (no) settle(message, no.dataset.fxDismiss, false);
    });
  });
}
