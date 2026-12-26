import { esc } from "../../core/html.mjs";
/**
 * Chat card for using an item (items R75-R77; design m2d/Charges): who used what, the "when used" changes
 * (+/- amounts per resource), charges left and what happens when empty. A rolled item adds the roll below.
 * Pure: returns HTML with every text escaped. The message follows the user's roll mode (posted with messageMode).
 */

/** One line per target of an attached effect (effects R30; design m5/UseEffects): the effect, who got it, what it really did. */
export function effectLine(r, L, F) {
  const name = `${esc(r.name ?? "")}${r.stacks > 1 ? ` ×${r.stacks}` : ""}`;
  // Waiting for the GM (owner 2026-11-12): the buttons are removed for everyone but the GM when the card is drawn.
  if (r.pending) {
    return `<div class="bxf-usecard__fx is-pending" data-fx-pending="${esc(r.id)}" style="--e: var(--bxf-rarity-${esc(r.rarity ?? "common")}-name)"><span><b class="bxf-usecard__fxname">${name}</b> → ${esc(r.targetName ?? "")}</span><span class="bxf-usecard__wait">${esc(L("BUXA.Use.FxWaiting"))}</span><span class="bxf-usecard__gm"><button type="button" data-fx-confirm="${esc(r.id)}">${esc(L("BUXA.Use.FxApply"))}</button><button type="button" data-fx-dismiss="${esc(r.id)}">${esc(L("BUXA.Use.FxMissed"))}</button></span></div>`;
  }
  // Board 68 C: a stack's chance did not come up, or stacks were used up.
  if (r.missed) return `<div class="bxf-usecard__fx is-failed"><span>${esc(F("BUXA.Use.StackMissed", { name: r.name ?? "", chance: r.chance, roll: r.d100, target: r.targetName || "?" }))}</span></div>`;
  if (typeof r.took === "number" && r.ok) return `<div class="bxf-usecard__fx" style="--e: var(--bxf-rarity-${esc(r.rarity ?? "common")}-name)"><span><b class="bxf-usecard__fxname">${esc(r.name ?? "")}</b> ${esc(F("BUXA.Use.StackTook", { n: r.took, target: r.targetName || "?" }))}</span></div>`;
  if (r.dismissed) return `<div class="bxf-usecard__fx is-failed"><span>${esc(F("BUXA.Use.FxDismissed", { effect: r.name ?? "", target: r.targetName || "?" }))}</span></div>`;
  if (!r.ok) return `<div class="bxf-usecard__fx is-failed"><span>${esc(F("BUXA.Use.FxFailed", { target: r.targetName || "?" }))}</span></div>`;
  const amounts = (r.lines ?? []).map((l) => {
    if (l.kind === "roll") return `<b>${esc(l.formula)} = ${esc(l.total)}</b>${l.label ? ` ${esc(l.label)}` : ""}`;
    if (l.kind !== "resource") return "";
    return `<b class="${l.delta >= 0 ? "is-up" : "is-down"}">${l.delta > 0 ? "+" : l.delta < 0 ? "−" : ""}${Math.abs(l.delta)} ${esc(l.name)}</b>${l.label ? ` ${esc(l.label)}` : ""}`;
  }).filter(Boolean).join(" · ");
  const turns = Number.isInteger(r.turns) ? ` <i>${esc(F(r.turns === 1 ? "BUXA.Fx.Turn" : "BUXA.Fx.Turns", { n: r.turns }))}</i>` : "";
  return `<div class="bxf-usecard__fx" style="--e: var(--bxf-rarity-${esc(r.rarity ?? "common")}-name)"><span><b class="bxf-usecard__fxname">${name}</b> → ${esc(r.targetName ?? "")}${turns}</span><span>${amounts}</span></div>`;
}

export function useCardHtml({ actorName, itemName, rarity = "common", changes = [], charges = null, outcome = null, effects = [], group = "", vs = null, notes = [], moves = null, localize: L, format: F }) {
  const signed = (n) => (n > 0 ? `+${n}` : `${n}`);
  // Someone else's resource carries their name (2026-12-24); nothing there to take, and what the GM's client did not do, are said.
  const lines = changes.map((c) => (c.name && !c.delta ? `<span class="bxf-usecard__chg">${esc(F("BUXA.Use.NothingThere", { name: c.name, label: c.label }))}</span>` : `<span class="bxf-usecard__chg ${c.delta >= 0 ? "is-up" : "is-down"}">${c.name ? `${esc(c.name)}: ` : ""}${esc(c.label)} <b>${esc(signed(c.delta))}</b>${c.name && c.ok === false ? ` ${esc(L("BUXA.Use.NotDone"))}` : ""}</span>`)).join(" · ");
  const parts = [];
  if (charges) parts.push(esc(F("BUXA.Use.ChargesLeft", { left: charges.remaining, max: charges.max })));
  // Charges that moved on their own: kept by luck, given back or lost by how the roll went (2026-12-24).
  if (moves?.kept) parts.push(esc(L("BUXA.Use.Kept")));
  if (moves?.moved) parts.push(esc(F(moves.moved > 0 ? "BUXA.Use.Gained" : "BUXA.Use.Lost", { n: Math.abs(moves.moved) })));
  if (outcome?.spared) parts.push(esc(L("BUXA.Use.Outcome.spared")));
  else if (outcome && outcome.action !== "none") parts.push(esc(L(`BUXA.Use.Outcome.${outcome.action}`)));
  return `<div class="bxf bxf-usecard" style="--c: var(--bxf-rarity-${esc(rarity)})">
  <div class="bxf-usecard__title">${esc(F("BUXA.Use.Title", { actor: actorName, item: itemName }))}${group ? ` <span class="bxf-usecard__grp">· ${esc(group)}</span>` : ""}</div>
  ${vs ? `<div class="bxf-usecard__vs ${vs.won ? "is-win" : "is-loss"}">${esc(F(vs.name ? "BUXA.Grp.CardVsTarget" : "BUXA.Grp.CardVsNumber", { name: vs.name, n: vs.total }))} → <b>${esc(L(vs.won ? "BUXA.Grp.Win" : "BUXA.Grp.Loss"))}</b></div>` : ""}
  ${notes.map((n) => `<div class="bxf-usecard__note">${esc(n)}</div>`).join("")}
  ${lines ? `<div class="bxf-usecard__lines">${lines}</div>` : ""}
  ${effects.map((r) => effectLine(r, L, F)).join("")}
  ${parts.length ? `<div class="bxf-usecard__meta">${parts.join(" · ")}</div>` : ""}
</div>`;
}
