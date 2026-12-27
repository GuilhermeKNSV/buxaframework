import { MODULE_ID } from "../../data/module.mjs";
import { createForms } from "../../services/forms.mjs";
import { notices } from "../base/notices.mjs";
import { explainUse } from "../base/use-why.mjs";
import { readPlayedRules } from "../../core/items/played.mjs";

/**
 * Forms at play time (board 95 A): wires the forms service to item use (using a form starts it, using it again ends
 * it, items a form turned off are refused), combat turns (keep-up cost at the start, turns counted at the end; the
 * active GM processes turns) and resource changes (ends below a share). A short chat line says when a form starts
 * and ends, and why it ended.
 * deps: { env, gateway, itemUse, progression, effects, skills, looks } → the forms service
 */
export function setupForms({ env, gateway, itemUse, progression, effects = null, skills = null, looks = null }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const resources = {
    get: (actor, id) => progression.state(actor).resources?.find((r) => r.id === id) ?? null,
    change: async (actor, id, delta) => {
      const r = progression.state(actor).resources?.find((x) => x.id === id);
      if (!r) return { ok: false };
      return progression.editResource(actor, id, "value", Math.max(0, Math.min(r.max, r.value + delta)));
    }
  };
  const say = (actor, text) => {
    env.ChatMessage?.create?.({ content: `<div class="bxf-form-chat">${env.foundry.utils.escapeHTML(text)}</div>`, speaker: { alias: actor.name } }).catch(() => {});
  };
  const svc = createForms({
    gateway, moduleId: MODULE_ID, resources, effects, skills, isGM: () => env.game.user.isGM === true,
    paint: (actor, look) => (looks?.paint ? looks.paint(actor, look) : Promise.resolve({ ok: false })),
    cardOf: (actor, id, rules) => looks?.formCard?.(actor, id, rules) ?? null,
    removeItems: (actor, ids) => actor.deleteEmbeddedDocuments("Item", ids, { buxa: { via: "forms" } }),
    logger: { warn: (...a) => console.warn("Buxa |", ...a), error: (...a) => console.error("Buxa |", ...a) },
    announce: (actor, kind, d) => {
      if (kind === "start") say(actor, F(d.left ? "BUXA.Form.Chat.startTurns" : "BUXA.Form.Chat.start", { actor: actor.name, name: d.name, n: d.left ?? 0 }));
      else say(actor, `${F(`BUXA.Form.Chat.end.${d.reason}`, { actor: actor.name, name: d.name })}${d.after ? ` ${L("BUXA.Form.Chat.after")}` : ""}`);
    }
  });

  itemUse?.addUseGate?.((item, rules) => svc.gate(item, rules), { look: (item, rules) => svc.refused(item, rules) });
  itemUse?.addAfterUse?.(async (item, rules) => { if (rules?.kind === "form") await svc.start(item); });

  // Turns: the active GM processes them (as for timed effects and DNA).
  env.Hooks.on(`${MODULE_ID}.combatTurn`, ({ combat, start, end }) => {
    if (!env.game.user.isActiveGM) return;
    const actorOf = (id) => (id ? combat.combatants.get(id)?.actor : null);
    const ended = actorOf(end);
    const started = actorOf(start);
    (ended ? svc.turnEnd(ended) : Promise.resolve()).then(() => (started ? svc.turnStart(started) : null)).catch((e) => console.error("Buxa | form turn failed", e));
  });
  env.Hooks.on("deleteCombat", (combat) => {
    if (!env.game.user.isActiveGM) return;
    for (const c of combat.combatants ?? []) if (c.actor) svc.fightOver(c.actor).catch((e) => console.error("Buxa | form end failed", e));
  });
  // Resource changes and lost form items: the client that made the change checks (one writer).
  env.Hooks.on("updateActor", (actor, changes, _o, userId) => {
    if (userId !== env.game.user.id || !actor?.isOwner) return;
    if (changes.system !== undefined || changes.flags?.[MODULE_ID]?.resources !== undefined) svc.check(actor).catch(() => {});
  });
  env.Hooks.on("deleteItem", (item, _o, userId) => { if (userId === env.game.user.id && item.parent?.isOwner) svc.check(item.parent).catch(() => {}); });

  /** On an item list (the NPC sheet has no skills tab): right-click a form to put it on, or to end it (owner 2026-12-27). */
  const menu = {
    entries: (sheet, item) => {
      const rules = readPlayedRules(item?._source?.flags?.[MODULE_ID]);
      if (rules?.kind !== "form" || !sheet.actor?.isOwner) return [];
      return [svc.isOn(item) ? { key: "form:end", label: L("BUXA.Form.Menu.End") } : { key: "form:use", label: L("BUXA.Inv.Menu.Use"), icon: "use" }];
    },
    run: async (_sheet, key, item) => {
      if (key === "form:end") return svc.end(item.actor, item.id);
      if (key === "form:use") return explainUse(await itemUse.use(item, readPlayedRules(item._source?.flags?.[MODULE_ID])), L);
      return undefined;
    }
  };
  return { ...svc, menu, warnBlocked: (r) => { if (r?.reason === "form-blocked") notices.warn(F("BUXA.Form.Blocked", { form: r.form })); } };
}
