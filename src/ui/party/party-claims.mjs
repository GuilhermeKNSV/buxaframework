import { MODULE_ID } from "../../data/module.mjs";
import { createItemClaims } from "../../services/item-claims.mjs";

/**
 * Board 82 (A): on the party (shared) actor, an item another player is moving is greyed, framed in their player
 * colour with their name under it, and cannot be picked up. Wraps the claims service for the inventory tab.
 * → { holder(actor, id), claim(actor, id), release(actor, id), mark(root, actor) }
 */
export function setupPartyClaims({ env, authority, party }) {
  const users = () => env.game.users;
  const service = createItemClaims({
    authority,
    socket: { emit: (...a) => env.game.socket.emit(...a), on: (...a) => env.game.socket.on(...a) },
    channel: `module.${MODULE_ID}`,
    getUser: () => env.game.user,
    isActiveGM: (id) => users()?.activeGM?.id === id,
    isOnline: (id) => users()?.get(id)?.active !== false,
    env
  });
  service.register();
  env.Hooks.once("ready", () => service.start());
  env.Hooks.on("userConnected", (user, connected) => { if (!connected) service.dropUser(user.id); });

  const who = (userId) => {
    const u = users()?.get(userId);
    if (!u) return null;
    const color = u.color?.css ?? (typeof u.color === "string" ? u.color : "#d9b25a");
    return { name: u.character?.name || u.name, color };
  };
  const applies = (actor) => Boolean(actor?.uuid && party.isParty(actor));

  function mark(root, actor) {
    if (!root || !applies(actor)) return;
    for (const el of root.querySelectorAll(".bxf-inv__item[data-item-id], .bxf-eq__slot [data-item-id]")) {
      const id = service.holder(actor.uuid, el.dataset.itemId);
      const w = id ? who(id) : null;
      el.classList.toggle("is-claimed", Boolean(w));
      el.querySelector(":scope > .bxf-claim")?.remove();
      if (!w) { el.style.removeProperty("--claim"); continue; }
      el.style.setProperty("--claim", w.color);
      const tag = env.document.createElement("span");
      tag.className = "bxf-claim";
      tag.textContent = w.name;
      el.append(tag);
    }
  }

  // A claim changed: mark the party's open windows again (no redraw, so nobody's own drag is disturbed).
  service.onChange(() => {
    const actor = party.actor?.();
    if (!actor) return;
    for (const app of Object.values(actor.apps ?? {})) if (app?.rendered) mark(app.element, actor);
  });

  return {
    holder: (actor, id) => (applies(actor) ? who(service.holder(actor.uuid, id)) : null),
    claim: async (actor, id) => {
      if (!applies(actor)) return { ok: true };
      const r = await service.claim(actor.uuid, id);
      return r.ok ? { ok: true } : { ok: false, who: who(r.by) };
    },
    release: (actor, id) => (applies(actor) ? service.release(actor.uuid, id) : null),
    mark
  };
}
