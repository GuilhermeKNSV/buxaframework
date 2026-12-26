import { readPlayedRules } from "../../core/items/played.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { createSkills } from "../../services/skills.mjs";
import { notices } from "../base/notices.mjs";
import { esc } from "../../core/html.mjs";

/**
 * Skills (board 57 A, owner 2026-11-14): the service, and what using a Learn skill item does — it asks first
 * ("Learn Flame Manipulation? … the Tome of Embers is used up"), then teaches, says so, and posts a short chat line.
 * Slot limits are world settings (0 = unlimited, the default).
 * deps: { env, gateway, registry } → { skills, learnFrom(item) }
 */
export function setupSkills({ env, gateway, registry }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const rulesOf = (item) => readPlayedRules(item?._source?.flags?.[MODULE_ID] ?? item?.flags?.[MODULE_ID]);
  const lim = (k) => { const n = registry.get(k); return Number.isInteger(n) && n > 0 ? n : null; };
  const skills = createSkills({
    gateway, rulesOf, limits: () => ({ skill: lim("skillSlots"), passive: lim("passiveSlots") }),
    resolve: (uuid) => env.foundry.utils.fromUuid(uuid).catch(() => null),
    docs: { create: (actor, data) => actor.createEmbeddedDocuments("Item", data), remove: (actor, ids) => actor.deleteEmbeddedDocuments("Item", ids, { buxa: { via: "skills" } }) }
  });

  async function learnFrom(item) {
    const actor = item.parent;
    // Every refusal says why once, here; the caller stays quiet ("cancelled").
    const refuse = (why) => { notices.warn(L(`BUXA.Skill.Why.${why}`)); return { ok: false, reason: "cancelled" }; };
    if (!actor?.isOwner) return refuse("not-allowed");
    const l = await skills.lesson(item);
    if (!l?.skill) return refuse("no-skill");
    const moves = l.moves.length ? F("BUXA.Skill.AskMoves", { n: l.moves.length }) : "";
    const used = l.consume ? F("BUXA.Skill.AskUsed", { item: `<b>${esc(item.name)}</b>` }) : "";
    const yes = await env.foundry.applications.api.DialogV2.confirm({
      window: { title: F("BUXA.Skill.AskTitle", { skill: l.skill.name }) }, classes: ["bxf", "bxf-dialog"],
      content: `<div class="bxf bxf-learn"><img src="${esc(l.skill.img)}" alt=""><p>${F("BUXA.Skill.Ask", { actor: esc(actor.name), skill: `<b>${esc(l.skill.name)}</b>` })}${moves}${used}</p></div>`,
      yes: { label: L("BUXA.Skill.LearnIt") }, no: { label: L("BUXA.Common.Cancel") }
    }).catch(() => false);
    if (!yes) return { ok: false, reason: "cancelled" };
    const r = await skills.learn(actor, item);
    if (!r.ok) return refuse(r.reason);
    notices.info(F("BUXA.Skill.Learned", { actor: actor.name, skill: r.skill }));
    await env.CONFIG.ChatMessage.documentClass.create({ speaker: env.CONFIG.ChatMessage.documentClass.getSpeaker({ actor }), content: `<p class="bxf-learned">${F("BUXA.Skill.LearnedChat", { actor: esc(actor.name), skill: `<b>${esc(r.skill)}</b>` })}</p>` });
    return { ok: true, quiet: true, learned: r };
  }

  // A deleted branch takes its moves with it (no loose moves left behind). Only the client that deleted it writes.
  env.Hooks?.on?.("deleteItem", (item, _options, userId) => {
    const actor = item.parent;
    if (userId !== env.game.user.id || actor?.documentName !== "Actor" || rulesOf(item)?.kind !== "branch") return;
    const ids = [...actor.items].filter((i) => i._source?.flags?.[MODULE_ID]?.skill?.branchOf === item.id).map((i) => i.id);
    if (ids.length) actor.deleteEmbeddedDocuments("Item", ids).catch(() => {});
  });

  // An item that gave slots is gone, or the world limit went down: what no longer fits is unequipped. Waits a moment, so
  // an item that is only being replaced (upgraded, moved) keeps the loadout as it is.
  const waiting = new Map();
  const trimSoon = (actor) => {
    if (actor?.documentName !== "Actor" || actor.type === "npc") return;
    clearTimeout(waiting.get(actor.uuid));
    waiting.set(actor.uuid, setTimeout(async () => {
      waiting.delete(actor.uuid);
      const r = await skills.trim(actor).catch((error) => { console.error("Buxa | skill slots", error); return null; });
      if (r?.dropped?.length) notices.info(F("BUXA.SkillPanel.Trimmed", { names: r.dropped.map((id) => actor.items.get(id)?.name).filter(Boolean).join(", ") }));
    }, 300));
  };
  for (const hook of ["updateItem", "deleteItem"]) env.Hooks?.on?.(hook, (item, _a, _b, id) => { if ((hook === "deleteItem" ? _b : id) === env.game.user.id && item.parent) trimSoon(item.parent); });
  env.Hooks?.on?.("updateSetting", (setting, _c, _o, userId) => {
    if (userId !== env.game.user.id || ![`${MODULE_ID}.skillSlots`, `${MODULE_ID}.passiveSlots`].includes(setting.key)) return;
    for (const a of env.game.actors ?? []) trimSoon(a);
  });

  /** Forget a skill (right-click in the Skills panel): asks first; a branch goes with its moves. */
  async function forget(actor, id) {
    const item = actor?.items.get(id);
    if (!item || !actor.isOwner) return;
    // Owner 2026-12-05: forgetting is the GM's unless the world setting playersRemove allows players.
    if (!env.game.user.isGM && registry.get("playersRemove") !== true) return notices.warn(L("BUXA.SkillPanel.WhyGmForgets"));
    // A skill a skill tree or a worn item gives is not the player's to forget (the tree node or the item would still
    // say it is there); the GM can.
    const given = item._source?.flags?.[MODULE_ID]?.granted;
    if (given && !env.game.user.isGM) return notices.warn(L(given.item ? "BUXA.SkillPanel.WhyFromItem" : "BUXA.SkillPanel.WhyFromTree"));
    const moves = [...actor.items].filter((i) => i._source?.flags?.[MODULE_ID]?.skill?.branchOf === id).length;
    const yes = await env.foundry.applications.api.DialogV2.confirm({
      window: { title: F("BUXA.SkillPanel.ForgetTitle", { skill: item.name }) }, classes: ["bxf", "bxf-dialog"],
      content: `<div class="bxf bxf-learn"><img src="${esc(item.img)}" alt=""><p>${F("BUXA.SkillPanel.ForgetAsk", { actor: esc(actor.name), skill: `<b>${esc(item.name)}</b>` })}${moves ? F("BUXA.SkillPanel.ForgetMoves", { n: moves }) : ""}</p></div>`,
      yes: { label: L("BUXA.SkillPanel.Forget") }, no: { label: L("BUXA.Common.Cancel") }
    }).catch(() => false);
    // The skill may be gone by now (another window, the GM): nothing to do then.
    if (!yes || !actor.items.get(id)) return;
    try { await item.delete(); } catch (error) { console.error("Buxa | forget failed", error); return notices.warn(L("BUXA.SkillPanel.ForgetFailed")); }
    notices.info(F("BUXA.SkillPanel.Forgot", { actor: actor.name, skill: item.name }));
  }

  return { skills, learnFrom, forget };
}
