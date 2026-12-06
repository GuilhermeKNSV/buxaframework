import { MODULE_ID } from "../../data/module.mjs";

/*
 * "Roll initiative" in chat (owner 2026-12-05): when a player's character joins a combat without an initiative, its
 * owners get a whispered card with one button (1d20 + the initiative stat). Once rolled, the card shows the number.
 * Flag on the message: flags.buxaframework.iniPrompt = { schemaVersion, combat, combatant }.
 * Verified V14: hooks createCombatant(doc, options, userId), updateCombatant(doc, changes), renderChatMessageHTML
 * (message, html); ChatLog#updateMessage(message) re-renders a card (client/applications/sidebar/tabs/chat.mjs:1172);
 * ChatMessage#visible: a whisper shows to its author and the users it names, so GMs are named too.
 */
export const INI_PROMPT_VERSION = 1;

export function readIniPrompt(flags) {
  const f = flags?.[MODULE_ID]?.iniPrompt;
  return f && f.schemaVersion === INI_PROMPT_VERSION && typeof f.combat === "string" && typeof f.combatant === "string" ? { combat: f.combat, combatant: f.combatant } : null;
}

/** Players who own the actor (never GMs). users: [{ id, isGM, owns: bool }] → ids */
export const playerOwners = (users) => users.filter((u) => !u.isGM && u.owns).map((u) => u.id);

/** The card's view. c: { name, initiative, canRoll, gone }, bonus: number | null */
export function iniPromptView(c, bonus, { L }) {
  if (!c || c.gone) return { name: c?.name ?? "", text: L("BUXA.Ini.Gone") };
  if (typeof c.initiative === "number") return { name: c.name, value: String(Math.round(c.initiative)), text: L("BUXA.Ini.Rolled") };
  const formula = Number.isFinite(bonus) && bonus !== 0 ? `1d20 ${bonus < 0 ? "−" : "+"} ${Math.abs(bonus)}` : "1d20";
  return { name: c.name, formula, canRoll: c.canRoll === true, text: L(c.canRoll ? "BUXA.Ini.Ask" : "BUXA.Ini.Waiting") };
}

export function iniPromptHtml(v, { L, esc }) {
  const head = `<div class="bxf-atkcard__head"><span class="bxf-atkcard__name">${esc(v.name)}</span><span class="bxf-atkcard__vs">${esc(L("BUXA.Ini.Title"))}</span></div>`;
  if (v.value) return `<div class="bxf bxf-atkcard bxf-inicard">${head}<div class="bxf-atkcard__test"><span class="bxf-atkcard__total">${esc(v.value)}</span><span class="bxf-atkcard__formula">${esc(v.text)}</span></div></div>`;
  const btn = v.canRoll ? `<button type="button" class="bxf-atkcard__btn is-main" data-bxf-ini="roll"><i class="fa-solid fa-dice-d20" inert></i> ${esc(L("BUXA.Cp.RollIni"))}</button>` : "";
  return `<div class="bxf bxf-atkcard bxf-inicard">${head}<div class="bxf-atkcard__test">${btn}<span class="bxf-atkcard__formula">${v.formula ? `<b>${esc(v.formula)}</b> · ` : ""}${esc(v.text)}</span></div></div>`;
}

/** deps: { env } */
export function installIniPrompt({ env }) {
  const { game, Hooks } = env;
  const L = (k) => game.i18n.localize(k);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const combatantOf = (p) => game.combats?.get(p.combat)?.combatants.get(p.combatant) ?? null;

  /** The initiative bonus dnd5e (and Buxa's hook) will add, whole part only (no Dex tiebreaker decimals). */
  function bonusOf(actor) {
    try {
      const cfg = actor?.getInitiativeRollConfig?.();
      if (!cfg?.parts?.length) return 0;
      const r = new env.foundry.dice.Roll(cfg.parts.join(" + "), cfg.data).evaluateSync({ strict: false });
      return Math.trunc(r.total ?? 0);
    } catch { return null; }
  }

  async function prompt(c) {
    const actor = c.actor;
    if (!actor || typeof c.initiative === "number" || c.isDefeated) return;
    const owners = playerOwners([...game.users].map((u) => ({ id: u.id, isGM: u.isGM, owns: actor.testUserPermission(u, "OWNER") })));
    if (!owners.length) return;
    const gms = [...game.users].filter((u) => u.isGM).map((u) => u.id);
    await env.ChatMessage.create({
      speaker: { alias: c.name }, whisper: [...new Set([...owners, ...gms])], content: `<p>${esc(c.name)}: ${esc(L("BUXA.Cp.RollIni"))}</p>`,
      flags: { [MODULE_ID]: { iniPrompt: { schemaVersion: INI_PROMPT_VERSION, combat: c.parent.id, combatant: c.id } } }
    });
  }

  Hooks.on("createCombatant", (c, _o, userId) => { if (userId === game.user.id) prompt(c).catch((e) => console.warn("Buxa | initiative prompt", e)); });
  Hooks.on("updateCombatant", (c, changes) => {
    if (!("initiative" in (changes ?? {}))) return;
    for (const m of game.messages ?? []) { const p = readIniPrompt(m.flags); if (p?.combatant === c.id && p.combat === c.parent?.id) env.ui?.chat?.updateMessage?.(m); }
  });
  Hooks.on("renderChatMessageHTML", (message, html) => {
    const p = readIniPrompt(message.flags);
    const box = p ? html.querySelector(".message-content") : null;
    if (!box) return;
    const c = combatantOf(p);
    const v = iniPromptView(c ? { name: c.name, initiative: c.initiative, canRoll: c.isOwner && !c.isDefeated } : { gone: true, name: message.speaker?.alias }, c ? bonusOf(c.actor) : null, { L });
    box.innerHTML = iniPromptHtml(v, { L, esc });
    box.querySelector("[data-bxf-ini=roll]")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget; // null after the await
      btn.disabled = true;
      try { await c.parent.rollInitiative([c.id]); } catch (err) { console.warn("Buxa | initiative roll", err); btn.disabled = false; }
    });
  });
}
