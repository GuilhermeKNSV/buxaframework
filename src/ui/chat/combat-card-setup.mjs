import { readSession } from "../../core/attacks/session.mjs";
import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { combatCardView } from "./combat-card.mjs";

const TEMPLATE = `${TEMPLATE_ROOT}/chat/combat-card.hbs`;

/**
 * Draws the combat card into every message that holds an attack use, and runs its buttons through the combat flow.
 * The card is drawn from the flag each time Foundry renders the message, so every client sees the same state.
 * Hook: renderChatMessageHTML(message, html) (client/documents/chat-message.mjs:449, V14).
 * deps: { env, flow, defaults(), why(reason), notify }
 */
export function installCombatCards({ env, flow, why, notify, resourceLabel = null }) {
  const { game, foundry, Hooks } = env;
  const L = (k) => game.i18n.localize(k);
  const F = (k, d) => game.i18n.format(k, d);
  const nameOf = (uuid) => foundry.utils.fromUuidSync?.(uuid)?.name ?? "?";
  const owns = (uuid) => foundry.utils.fromUuidSync?.(uuid)?.isOwner === true;
  const resName = (id) => resourceLabel?.(id) ?? id;
  const targeted = () => [...(game.user.targets ?? [])].filter((t) => t.actor).map((t) => ({ actor: t.actor.uuid, token: t.document?.uuid ?? null, name: t.name ?? t.actor.name }));
  foundry.applications.handlebars.loadTemplates({ "bxf-atk-apply": `${TEMPLATE_ROOT}/chat/combat-card-apply.hbs` });

  const done = (res) => { if (res && res.ok === false && res.reason !== "already-applied") notify.warn(why(res.reason)); };
  async function press(message, el) {
    const act = el.dataset.atk;
    const id = message.id;
    if (act === "targets") {
      const list = targeted();
      if (!list.length) return notify.warn(L("BUXA.Atk.Why.no-target"));
      return done(await flow.challenge(id, list));
    }
    if (act === "counter") return done(await flow.counter(id, el.dataset.actor));
    if (act === "settle") return done(await flow.decide(id, el.dataset.actor, el.dataset.outcome));
    if (act === "next") return done(await flow.next(id));
    if (act === "apply") return done(await flow.apply(id, el.dataset.part, el.dataset.actor));
    if (act === "apply-targets") {
      const list = targeted();
      if (!list.length) return notify.warn(L("BUXA.Atk.Why.no-target"));
      for (const t of list) done(await flow.apply(id, el.dataset.part, t.actor));
      return undefined;
    }
    if (act === "undo") return done(await flow.undo(id, el.dataset.key));
    return undefined;
  }

  Hooks.on("renderChatMessageHTML", (message, html) => {
    const s = readSession(message.flags?.[MODULE_ID]);
    if (!s) return;
    const box = html.querySelector(".message-content");
    if (!box) return;
    (async () => {
      const loaded = await flow.load(message.id);
      if (loaded.error) return;
      const view = combatCardView(s, loaded.attack, { L, F, me: game.user, owns, nameOf, resName });
      box.innerHTML = await foundry.applications.handlebars.renderTemplate(TEMPLATE, view);
    })().catch((error) => console.error(`${MODULE_ID} | combat card`, error));
    html.addEventListener("click", (event) => {
      const el = event.target.closest?.("[data-atk]");
      if (!el || !html.contains(el) || el.disabled) return;
      event.preventDefault();
      el.disabled = true;
      press(message, el).finally(() => { el.disabled = false; });
    });
  });
}
