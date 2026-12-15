import { MODULE_ID } from "../../data/module.mjs";

/*
 * Owner 2026-12-13: the prompt is now a box on the player's screen (no new chat cards); old cards still render.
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

/** The on-screen box. rows: [{ key, name, img, formula, busy }] */
export function iniPopupHtml(rows, { L, esc }) {
  const items = rows.map((r) => `<div class="bxf-inipop__row">${r.img ? `<img src="${esc(r.img)}" alt="">` : ""}<span class="bxf-inipop__who"><b>${esc(r.name)}</b><small>${esc(r.formula ?? "1d20")}</small></span><button type="button" data-ini-roll="${esc(r.key)}"${r.busy ? " disabled" : ""}><i class="fa-solid fa-dice-d20" inert></i> ${esc(L("BUXA.Cp.RollIni"))}</button></div>`).join("");
  return `<div class="bxf-inipop__box" role="dialog" aria-labelledby="bxf-inipop-t"><b id="bxf-inipop-t" class="bxf-inipop__title">${esc(L("BUXA.Ini.PopTitle"))}</b>${items}</div>`;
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

  // Owner 2026-12-13: "move the roll initiative button players get in chat to a popup on their screen". Each player
  // sees one box at the top of the screen for their characters in a fight on this scene that have no initiative yet.
  let box = null;
  let rolling = new Set();
  function pending() {
    if (game.user?.isGM) return [];
    const sceneId = env.canvas?.scene?.id ?? null;
    return [...(game.combats ?? [])].filter((cb) => !cb.scene || cb.scene.id === sceneId)
      .flatMap((cb) => [...cb.combatants].filter((c) => c.isOwner && c.actor?.hasPlayerOwner && typeof c.initiative !== "number" && !c.isDefeated));
  }
  function refresh() {
    const list = pending();
    if (!list.length) { box?.remove(); box = null; return; }
    if (!box) {
      box = env.document.createElement("div");
      box.className = "bxf bxf-inipop";
      box.addEventListener("click", async (e) => {
        const b = e.target.closest?.("[data-ini-roll]");
        if (!b) return;
        const [cbId, cId] = b.dataset.iniRoll.split(".");
        const cb = game.combats?.get(cbId);
        if (!cb || rolling.has(cId)) return;
        rolling.add(cId); b.disabled = true;
        try { await cb.rollInitiative([cId]); } catch (err) { console.warn("Buxa | initiative roll", err); }
        rolling.delete(cId); refresh();
      });
      env.document.body.append(box);
    }
    box.innerHTML = iniPopupHtml(list.map((c) => ({ key: `${c.parent.id}.${c.id}`, name: c.name, img: c.token?.texture?.src ?? c.img ?? c.actor?.img ?? "", formula: iniPromptView({ name: c.name, canRoll: true }, bonusOf(c.actor), { L }).formula, busy: rolling.has(c.id) })), { L, esc });
  }
  const later = () => env.setTimeout?.(refresh, 0) ?? refresh();
  for (const h of ["createCombatant", "deleteCombatant", "createCombat", "deleteCombat", "updateCombat", "canvasReady"]) Hooks.on(h, later);
  Hooks.once?.("ready", later);

  Hooks.on("updateCombatant", (c, changes) => {
    later();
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
