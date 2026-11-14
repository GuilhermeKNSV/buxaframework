import { rollView } from "../../core/dice/roll-view.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * Roll cards (board 55 B, owner 2026-11-14): each roll in a chat message shows its dice as small die shapes with
 * their faces (the dropped one of advantage faded), the bonuses, "=", and the total in a box; a line under it says
 * advantage, a natural 20 or 1, or the damage type. Foundry's own formula and total are hidden; clicking the card
 * still opens the dice details (Foundry's expandRoll). For the GM the total box is a handle to drag the result onto a
 * creature (ui/chat/roll-drag). Rolls a player may not see (blind) are left as Foundry shows them.
 * deps: { env, enabled() (world switch rollCards), drag?: { start(event, amount) } }
 */
export function rollCardHtml(view, { localize: L, isGM = false }) {
  const tag = [
    view.tag ? L(`BUXA.Roll.${view.tag}`) : "",
    view.nat === "20" ? L("BUXA.Roll.nat20") : view.nat === "1" ? L("BUXA.Roll.nat1") : "",
    view.type ?? ""
  ].filter(Boolean).join(" · ");
  const dice = view.dice.map((d) => `<span class="bxf-roll__die is-d${d.faces}${d.kept ? "" : " is-drop"}${d.minus ? " is-minus" : ""}"><span>${d.face}</span></span>`).join("");
  const bonus = view.bonus.map((b) => `<span class="bxf-roll__mod">${esc(b)}</span>`).join("");
  const handle = isGM && view.total !== null ? ` data-bxf-total="${view.total}"` : "";
  return `<div class="bxf bxf-roll is-${view.kind}${view.nat ? ` is-nat${view.nat}` : ""}">
    <div class="bxf-roll__math">${dice}${bonus}${dice || bonus ? '<span class="bxf-roll__eq">=</span>' : ""}<span class="bxf-roll__total"${handle}>${view.total ?? "?"}</span></div>
    ${tag ? `<div class="bxf-roll__tag">${esc(tag)}</div>` : ""}
  </div>`;
}

export function installRollCards({ env, enabled, drag = null }) {
  const L = (k) => env.game.i18n.localize(k);
  const damageTypeOf = (roll) => {
    const t = roll.options?.type ?? roll.options?.types?.[0];
    const label = t && env.CONFIG?.DND5E?.damageTypes?.[t]?.label;
    return label ? L(label) : "";
  };

  env.Hooks.on("renderChatMessageHTML", (message, html) => {
    if (!enabled() || !message.rolls?.length || !html?.querySelectorAll) return;
    // A roll this user may not see keeps Foundry's "?" card.
    if (message.isContentVisible === false || (message.blind && !env.game.user.isGM)) return;
    const boxes = [...html.querySelectorAll(".dice-roll")];
    message.rolls.forEach((roll, i) => {
      const box = boxes[i];
      const result = box?.querySelector(".dice-result");
      if (!result || box.classList.contains("bxf-rolled")) return;
      const damage = roll.constructor?.name === "DamageRoll" || message.flags?.dnd5e?.roll?.type === "damage";
      const view = { ...rollView(roll.toJSON?.().terms ?? [], { total: roll.total, damage }), type: damage ? damageTypeOf(roll) : "" };
      box.classList.add("bxf-rolled");
      result.insertAdjacentHTML("afterbegin", rollCardHtml(view, { localize: L, isGM: env.game.user.isGM }));
    });
    if (drag && env.game.user.isGM) {
      html.addEventListener("pointerdown", (e) => {
        const t = e.target.closest?.("[data-bxf-total]");
        if (!t || e.button !== 0) return;
        drag.start(e, Number(t.dataset.bxfTotal), t);
      });
    }
  });
}
