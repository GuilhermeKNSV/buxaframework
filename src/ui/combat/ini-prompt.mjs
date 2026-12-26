import { stillOf } from "../../core/media/still.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { esc } from "../../core/html.mjs";
import { hotbarRect } from "../dice/follow-bar.mjs";

/*
 * Owner 2026-12-23: the call sits right above the player's hotbar and stays until they roll, one per character and
 * summon of theirs (before, a box at the top of the screen, 2026-12-13; before that chat cards, which still render).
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

/** The call above the hotbar. rows: [{ key, name, img, formula, busy }] */
export function iniCallHtml(rows, { L, esc }) {
  return rows.map((r) => `<button type="button" class="bxf-inicall__one" data-ini-roll="${esc(r.key)}"${r.busy ? " disabled" : ""}>${r.img ? `<img src="${esc(r.img)}" alt="">` : ""}<span class="bxf-inicall__who"><b>${esc(r.name)}</b><small>${esc(r.formula ?? "1d20")}</small></span><span class="bxf-inicall__go"><i class="fa-solid fa-dice-d20" inert></i>${esc(L("BUXA.Cp.RollIni"))}</span></button>`).join("");
}

/** Who called this combatant: the summoner's actor uuid (a skill's summon, or a bound one), or null. */
export const summonerOf = (c) => c?.token?.flags?.[MODULE_ID]?.summoned?.by ?? c?.actor?.flags?.[MODULE_ID]?.boundTo ?? null;

/**
 * Whether this user is the one to ask: they own it, and it is not another connected player's own character, or the
 * summon of one. c: combatant · user · users: iterable of User
 */
export function asksUser(c, user, users) {
  if (!c?.isOwner) return false;
  const who = summonerOf(c) ?? (c.actorId ? `Actor.${c.actorId}` : null);
  if (!who || user?.character?.uuid === who) return true;
  return ![...(users ?? [])].some((u) => u.id !== user?.id && u.active && !u.isGM && u.character?.uuid === who);
}

/** deps: { env, roll(combat, combatant) (ui/combat/roll-ini), moved() (the call came, went or changed size) } */
export function installIniPrompt({ env, roll = (cb, c) => cb.rollInitiative([c.id]), moved = () => {} }) {
  const { game, Hooks } = env;
  const L = (k) => game.i18n.localize(k);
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

  // Each player sees one call per character (or summon) of theirs in a fight on this scene that has no initiative yet.
  let box = null;
  let shown = "";
  let timer = null;
  const rolling = new Set();
  function pending() {
    if (game.user?.isGM) return [];
    const sceneId = env.canvas?.scene?.id ?? null;
    return [...(game.combats ?? [])].filter((cb) => !cb.scene || cb.scene.id === sceneId)
      .flatMap((cb) => [...cb.combatants].filter((c) => typeof c.initiative !== "number" && !c.isDefeated && c.actor?.hasPlayerOwner && asksUser(c, game.user, game.users)));
  }
  /** On top of the hotbar, wherever that is now (it slides when the sidebar opens). */
  function place() {
    if (!box?.style) return;
    const win = env.window ?? env;
    const r = hotbarRect(env.document, win);
    const left = `${Math.round(r.width ? r.left + r.width / 2 : (win.innerWidth ?? 1200) / 2)}px`;
    const bottom = `${Math.max(8, Math.round((win.innerHeight ?? 800) - r.top + 8))}px`;
    if (box.style.left === left && box.style.bottom === bottom) return;
    box.style.left = left; box.style.bottom = bottom;
    moved();
  }
  async function press(b) {
    const [cbId, cId] = b.dataset.iniRoll.split(".");
    const cb = game.combats?.get(cbId);
    const c = cb?.combatants.get(cId);
    if (!c || rolling.has(cId)) return;
    rolling.add(cId); refresh();
    try { await roll(cb, c); } catch (err) { console.warn("Buxa | initiative roll", err); }
    rolling.delete(cId); refresh();
  }
  function refresh() {
    const list = pending();
    if (!list.length) {
      if (!box) return;
      env.clearInterval?.(timer);
      box.remove(); box = null; shown = "";
      return moved();
    }
    if (!box) {
      box = env.document.createElement("div");
      box.className = "bxf bxf-inicall";
      box.addEventListener("click", (e) => { const b = e.target.closest?.("[data-ini-roll]"); if (b) press(b); });
      env.document.body.append(box);
      timer = env.setInterval?.(place, 200);
    }
    const html = iniCallHtml(list.map((c) => ({ key: `${c.parent.id}.${c.id}`, name: c.name, img: stillOf(c.token?.texture?.src, c.img, c.actor?.img), formula: iniPromptView({ name: c.name, canRoll: true }, bonusOf(c.actor), { L }).formula, busy: rolling.has(c.id) })), { L, esc });
    if (html !== shown) { shown = html; box.innerHTML = html; }
    place(); moved();
  }
  const later = () => env.setTimeout?.(refresh, 0) ?? refresh();
  for (const h of ["createCombatant", "deleteCombatant", "createCombat", "deleteCombat", "updateCombat", "canvasReady", "userConnected", "updateActor"]) Hooks.on(h, later);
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
      try { await roll(c.parent, c); } catch (err) { console.warn("Buxa | initiative roll", err); btn.disabled = false; }
    });
  });
}
