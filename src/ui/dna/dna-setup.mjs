import { MODULE_ID } from "../../data/module.mjs";
import { createDnaService } from "../../services/dna.mjs";
import { dnaFieldsOf } from "../../core/dna/dna.mjs";
import { notices } from "../base/notices.mjs";
import { provideLink } from "../base/links.mjs";

/**
 * DNA grants at play time (ADR 0017 phase 2): wires the DNA service to item use, item changes and combat turns,
 * and tells people what happened (a notice for whoever caused it; a whisper to the character's owners when a
 * timed DNA wears off on the GM's turn processing).
 * deps: { env, gateway, registry, itemUse }
 */
export function setupDna({ env, gateway, registry, itemUse }) {
  const F = (k, d) => env.game.i18n.format(k, d);
  const svc = createDnaService({
    gateway, moduleId: MODULE_ID, logger: { warn: (...a) => console.warn("Buxa |", ...a), error: (...a) => console.error("Buxa |", ...a) },
    getFieldIds: () => dnaFieldsOf(registry.get("progression")).map((f) => f.id),
    resolve: (uuid) => env.foundry.utils.fromUuid(uuid),
    docs: { create: (actor, data) => actor.createEmbeddedDocuments("Item", data, { buxa: { via: "dna" } }), remove: (actor, ids) => actor.deleteEmbeddedDocuments("Item", ids, { buxa: { via: "dna" } }) }
  });
  const fieldLabel = (id) => dnaFieldsOf(registry.get("progression")).find((f) => f.id === id)?.label ?? id;

  const tell = (actor, r, { whisper = false } = {}) => {
    const lines = [
      ...(r.gained ?? []).map((g) => F(g.turns ? "BUXA.Dna.Got.timed" : g.field ? "BUXA.Dna.Got.active" : "BUXA.Dna.Got.owned", { name: g.name, actor: actor.name, n: g.turns ?? 0, field: fieldLabel(g.field) })),
      ...(r.gained ?? []).filter((g) => g.clash).map((g) => F("BUXA.Dna.Why.clash", { name: g.clash })),
      ...(r.evolved ?? []).map((e) => F("BUXA.Dna.Got.evolved", { from: e.from ?? "?", to: e.to, actor: actor.name })),
      ...(r.ended ?? []).map((n) => F("BUXA.Dna.Got.ended", { name: n, actor: actor.name })),
      ...(r.restored ?? []).filter((x) => x.name).map((x) => F("BUXA.Dna.Got.back", { name: x.name, field: fieldLabel(x.field) }))
    ];
    if (!lines.length) return;
    for (const line of lines) notices.info(line);
    if (whisper) {
      const to = env.game.users.filter((u) => actor.testUserPermission(u, "OWNER")).map((u) => u.id);
      env.ChatMessage?.create?.({ content: `<div class="bxf-dna-chat">${lines.map((l) => `<p>${env.foundry.utils.escapeHTML(l)}</p>`).join("")}</div>`, whisper: to, speaker: { alias: actor.name } }).catch(() => {});
    }
  };

  itemUse?.addAfterUse?.(async (item, rules) => { const r = await svc.use(item, rules); if (item.actor) tell(item.actor, r); });
  // Board 101: skill trees and quests give DNA through the same service, with the same notices.
  provideLink("dna", { grant: async (actor, g, id) => { const r = await svc.grant(actor, g, id); tell(actor, r); return r; }, release: async (actor, g, id) => { const r = await svc.release(actor, g, id); tell(actor, r); return r; } });

  // "While worn / carried": the client that changed the item keeps the DNA in step.
  const resync = (actor, userId) => { if (userId === env.game.user.id && ["character", "npc"].includes(actor?.type)) svc.sync(actor).then((r) => tell(actor, r)); };
  for (const h of ["createItem", "updateItem", "deleteItem"]) env.Hooks.on(h, (item, _a, _b, userId) => resync(item.parent, typeof _b === "string" ? _b : userId ?? _a));
  env.Hooks.on("updateActor", (actor, changes, _o, userId) => { if (changes.flags?.[MODULE_ID]?.skills !== undefined || changes.flags?.[MODULE_ID]?.forms !== undefined) resync(actor, userId); });

  // Timed DNA counts the character's own turns (the active GM processes turns).
  env.Hooks.on(`${MODULE_ID}.combatTurn`, ({ combat, end }) => {
    if (!env.game.user.isActiveGM || !end) return;
    const actor = combat.combatants.get(end)?.actor;
    if (["character", "npc"].includes(actor?.type)) svc.tick(actor).then((r) => tell(actor, r, { whisper: true }));
  });

  return svc;
}
