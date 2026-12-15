import { rollView } from "../../core/dice/roll-view.mjs";
import { readAdjust, adjustedTotal, adjustParts } from "../../core/chat/roll-adjust.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const FALLBACK_PORTRAIT = "icons/svg/mystery-man.svg";

/**
 * Chat messages for rolls and item uses (board 56 C, owner 2026-11-14; replaces board 55's roll block). One frame per
 * message: the total in a tile down the left side (the GM drags it onto a creature, ui/chat/roll-drag), and on the
 * right the portrait and name (cut with "…"), what was rolled with its tags, Buxa's item line if any, and the dice as
 * small squares with the bonus. Foundry's and dnd5e's header, flavor and roll block are hidden; the message's own
 * buttons (dnd5e damage application, …) stay under it; clicking the tile opens the dice details. Rolls a player may
 * not see keep Foundry's card.
 */

/** One roll as a row: tile + dice. view: rollView(...) with { type? } */
export function rollRowHtml(view, { localize: L, isGM = false, index = 0 }) {
  const tags = [
    view.tag ? L(`BUXA.Roll.${view.tag}`) : "",
    view.nat === "20" ? L("BUXA.Roll.nat20") : view.nat === "1" ? L("BUXA.Roll.nat1") : "",
    view.type ?? ""
  ].filter(Boolean);
  // Owner 2026-12-13 ("show better the roll so it doesn't look stolen"): each die says which die it is, and the row
  // ends with the result: d20 14 · +4 DEX · = 18.
  const dice = view.dice.map((d) => `${d.term ? `<span class="bxf-msg__term">${d.minus ? "−" : ""}${esc(d.term)}</span>` : ""}<span class="bxf-msg__die${d.kept ? "" : " is-drop"}">${d.face}</span>`).join("");
  const bonus = view.bonus.map((b) => `<span class="bxf-msg__mod">${esc(b)}</span>`).join("")
    + (view.total !== null && (view.dice.length + view.bonus.length) > 1 || (view.total !== null && view.bonus.length) ? `<span class="bxf-msg__eq">= ${view.total}</span>` : "");
  const handle = isGM && view.total !== null ? ` data-bxf-total="${view.total}"` : "";
  // Board 120 A: a result the GM changed shows the rolled number struck through and each change.
  const adj = view.adj?.length ? `<span class="bxf-msg__adj">${view.adj.map((p) => `<span class="is-${p.kind}">${esc(p.text)}</span>`).join("")}</span>` : "";
  return {
    adj,
    tile: `<button type="button" class="bxf-msg__tile is-${view.kind}${view.nat ? ` is-nat${view.nat}` : ""}${adj ? " is-adjusted" : ""}" data-bxf-roll="${index}"${handle}><b>${view.total ?? "?"}</b><small>${L(view.heal ? "BUXA.Roll.Heal" : view.kind === "damage" ? "BUXA.Roll.Dmg" : "BUXA.Roll.Total")}</small></button>`,
    tags,
    dice: dice || bonus ? `<span class="bxf-msg__dice">${dice}${bonus}</span>` : ""
  };
}

/**
 * The whole card. m: { name, img, what, rolls: [view], use: html | "" (Buxa's item line), kind of the first roll }
 * The header's own controls (time, delete, dnd5e menu) are moved in afterwards by the hook.
 */
export function messageCardHtml(m, { localize: L, isGM = false }) {
  const rows = m.rolls.map((v, i) => rollRowHtml(v, { localize: L, isGM, index: i }));
  const first = rows[0];
  const kind = m.rolls[0]?.kind ?? "use";
  const nat = m.rolls[0]?.nat ? ` is-nat${m.rolls[0].nat}` : "";
  const what = [m.what, ...(first?.tags ?? [])].filter(Boolean).join(" · ");
  const tile = first ? first.tile : `<span class="bxf-msg__tile is-use">${m.useImg ? `<img src="${esc(m.useImg)}" alt="">` : ""}</span>`;
  const more = rows.slice(1).map((r) => `<div class="bxf-msg__more">${r.tile}<div class="bxf-msg__right">${r.tags.length ? `<span class="bxf-msg__what">${esc(r.tags.join(" · "))}</span>` : ""}${r.dice}${r.adj}</div></div>`).join("");
  return `<div class="bxf bxf-msg is-${kind}${nat}">
    <div class="bxf-msg__main">${tile}
      <div class="bxf-msg__right">
        <div class="bxf-msg__head"><img class="bxf-msg__face" src="${esc(m.img || FALLBACK_PORTRAIT)}" alt=""><b class="bxf-msg__name">${esc(m.name)}</b><span class="bxf-msg__meta"></span></div>
        ${what ? `<span class="bxf-msg__what">${esc(what)}</span>` : ""}
        ${m.use ? `<div class="bxf-msg__use"></div>` : ""}
        ${first?.dice ?? ""}${first?.adj ?? ""}
      </div>
    </div>${more}
  </div>`;
}

export function installRollCards({ env, enabled, drag = null, adjust = null }) {
  const L = (k) => env.game.i18n.localize(k);
  const damageTypeOf = (roll) => {
    const t = roll.options?.type ?? roll.options?.types?.[0];
    const label = t && env.CONFIG?.DND5E?.damageTypes?.[t]?.label;
    return label ? L(label) : "";
  };
  const portraitOf = (message) => {
    const s = message.speaker ?? {};
    const actor = (s.token && env.game.scenes?.get(s.scene)?.tokens?.get(s.token)?.actor) || env.game.actors?.get(s.actor);
    return actor?.img || message.author?.avatar || FALLBACK_PORTRAIT;
  };

  env.Hooks.on("renderChatMessageHTML", (message, html) => {
    if (!enabled() || !html?.querySelector || html.querySelector(".bxf-msg")) return;
    // A roll hidden from players (ui/chat/hidden-rolls) is never rebuilt into a card for them.
    if (message.flags?.buxaframework?.hiddenRoll === true && !env.game.user.isGM && message.author?.id !== env.game.user.id) return;
    const use = html.querySelector(".bxf-usecard");
    const rolls = message.rolls ?? [];
    if (!rolls.length && !use) return;
    // A roll this user may not see keeps Foundry's card.
    if (message.isContentVisible === false || (message.blind && !env.game.user.isGM)) return;
    const header = html.querySelector(".message-header");
    const flavor = header?.querySelector(".flavor-text");
    const what = use ? "" : (flavor?.textContent ?? "").trim();
    const adjusts = rolls.map((_, i) => readAdjust(message.flags?.buxaframework?.adjust, i));
    const views = rolls.map((roll, i) => {
      // Owner 2026-11-29: a Buxa roll says what it is for (damage, healing, a test, other).
      const kind = message.flags?.buxaframework?.rollKind;
      const damage = roll.constructor?.name === "DamageRoll" || message.flags?.dnd5e?.roll?.type === "damage" || kind === "damage";
      const v = rollView(roll.toJSON?.().terms ?? [], { total: roll.total, damage });
      // Board 120 A: the GM's change to this result (right-click the tile).
      const a = v.total === null ? null : adjusts[i];
      const adj = a ? { total: adjustedTotal(v.total, a), adj: adjustParts(v.total, a) } : {};
      return { ...v, ...adj, type: damage ? damageTypeOf(roll) : "", heal: kind === "healing" };
    });
    const card = messageCardHtml({ name: message.alias ?? message.speaker?.alias ?? "", img: portraitOf(message), what: use ? "" : what, rolls: views, use: Boolean(use), useImg: use?.querySelector("img")?.getAttribute("src") ?? "" }, { localize: L, isGM: env.game.user.isGM });
    html.classList.add("bxf-chatmsg");
    // The message's own box (Foundry and dnd5e style it unlayered): the card is the frame now.
    Object.assign(html.style, { padding: "0", background: "none", border: "none", borderRadius: "0", boxShadow: "none" });
    html.insertAdjacentHTML("afterbegin", card);
    const box = html.querySelector(".bxf-msg");
    // A portrait that does not load shows the default one (no broken-image marks).
    box.querySelector(".bxf-msg__face")?.addEventListener("error", (e) => { if (!e.target.src.endsWith(FALLBACK_PORTRAIT)) e.target.src = FALLBACK_PORTRAIT; }, { once: true });
    // Time, delete and dnd5e's menu move into the card's head; the item line moves into the card.
    const meta = box.querySelector(".bxf-msg__meta");
    for (const el of header?.querySelectorAll(":scope > .message-metadata, :scope > .chat-control, :scope > .whisper-to") ?? []) meta.append(el);
    if (use) box.querySelector(".bxf-msg__use")?.append(use);
    // Each tile opens its roll's dice details (Foundry's expandRoll on the hidden roll block).
    // (Set on the elements: dnd5e's unlayered rules would win over Buxa's layered CSS.)
    if (header) header.style.display = "none";
    const blocks = [...html.querySelectorAll(".message-content .dice-roll")];
    const show = (b) => { b.style.display = b.classList.contains("expanded") ? "" : "none"; };
    blocks.forEach((b) => { b.classList.add("bxf-rolled"); show(b); });
    box.addEventListener("click", (e) => {
      const t = e.target.closest?.("[data-bxf-roll]");
      const b = t && blocks[Number(t.dataset.bxfRoll)];
      if (!b) return;
      b.classList.toggle("expanded");
      show(b);
    });
    if (drag && env.game.user.isGM) {
      box.addEventListener("pointerdown", (e) => {
        const t = e.target.closest?.("[data-bxf-total]");
        if (!t || e.button !== 0) return;
        drag.start(e, Number(t.dataset.bxfTotal), t, message, { noDrFor: adjusts[Number(t.dataset.bxfRoll)]?.dr?.uuid ?? null });
      });
    }
    if (adjust && env.game.user.isGM) {
      box.addEventListener("contextmenu", (e) => {
        const t = e.target.closest?.("[data-bxf-total]");
        if (!t) return;
        e.preventDefault();
        e.stopPropagation();
        const i = Number(t.dataset.bxfRoll);
        adjust.open({ message, index: i, base: rolls[i]?.total, anchor: t });
      });
    }
  });
}
