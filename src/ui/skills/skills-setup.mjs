import { MODULE_ID } from "../../data/module.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { createSkills } from "../../services/skills.mjs";
import { notices } from "../base/notices.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * Skills (board 57 A, owner 2026-11-14): the service, and what using a Learn skill item does — it asks first
 * ("Learn Flame Manipulation? … the Tome of Embers is used up"), then teaches, says so, and posts a short chat line.
 * Slot limits are world settings (0 = unlimited, the default).
 * deps: { env, gateway, registry } → { skills, learnFrom(item) }
 */
export function setupSkills({ env, gateway, registry }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const rulesOf = (item) => readItemRules(item?._source?.flags?.[MODULE_ID]?.item ?? item?.flags?.[MODULE_ID]?.item);
  const lim = (k) => { const n = registry.get(k); return Number.isInteger(n) && n > 0 ? n : null; };
  const skills = createSkills({
    gateway, rulesOf, limits: () => ({ skill: lim("skillSlots"), passive: lim("passiveSlots") }),
    resolve: (uuid) => env.foundry.utils.fromUuid(uuid).catch(() => null),
    docs: { create: (actor, data) => actor.createEmbeddedDocuments("Item", data), remove: (actor, ids) => actor.deleteEmbeddedDocuments("Item", ids) }
  });

  async function learnFrom(item) {
    const actor = item.parent;
    if (!actor) return { ok: false, reason: "no-actor" };
    const l = await skills.lesson(item);
    if (!l?.skill) { notices.warn(L("BUXA.Skill.Why.no-skill")); return { ok: false, reason: "no-skill" }; }
    const moves = l.moves.length ? F("BUXA.Skill.AskMoves", { n: l.moves.length }) : "";
    const used = l.consume ? F("BUXA.Skill.AskUsed", { item: `<b>${esc(item.name)}</b>` }) : "";
    const yes = await env.foundry.applications.api.DialogV2.confirm({
      window: { title: F("BUXA.Skill.AskTitle", { skill: l.skill.name }) }, classes: ["bxf", "bxf-dialog"],
      content: `<div class="bxf bxf-learn"><img src="${esc(l.skill.img)}" alt=""><p>${F("BUXA.Skill.Ask", { actor: esc(actor.name), skill: `<b>${esc(l.skill.name)}</b>` })}${moves}${used}</p></div>`,
      yes: { label: L("BUXA.Skill.LearnIt") }, no: { label: L("BUXA.Common.Cancel") }
    }).catch(() => false);
    if (!yes) return { ok: false, reason: "cancelled" };
    const r = await skills.learn(actor, item);
    if (!r.ok) { notices.warn(L(`BUXA.Skill.Why.${r.reason}`)); return r; }
    notices.info(F("BUXA.Skill.Learned", { actor: actor.name, skill: r.skill }));
    await env.CONFIG.ChatMessage.documentClass.create({ speaker: env.CONFIG.ChatMessage.documentClass.getSpeaker({ actor }), content: `<p class="bxf-learned">${F("BUXA.Skill.LearnedChat", { actor: esc(actor.name), skill: `<b>${esc(r.skill)}</b>` })}</p>` });
    return { ok: true, learned: r };
  }

  return { skills, learnFrom };
}
