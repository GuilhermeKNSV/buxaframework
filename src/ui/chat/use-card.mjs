/**
 * Chat card for using an item (items R75-R77; design m2d/Charges): who used what, the "when used" changes
 * (+/- amounts per resource), charges left and what happens when empty. A rolled item adds the roll below.
 * Pure: returns HTML with every text escaped. The message follows the user's roll mode (posted with messageMode).
 */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function useCardHtml({ actorName, itemName, rarity = "common", changes = [], charges = null, outcome = null, localize: L, format: F }) {
  const signed = (n) => (n > 0 ? `+${n}` : `${n}`);
  const lines = changes.map((c) => `<span class="bxf-usecard__chg ${c.delta >= 0 ? "is-up" : "is-down"}">${esc(c.label)} <b>${esc(signed(c.delta))}</b></span>`).join(" · ");
  const parts = [];
  if (charges) parts.push(esc(F("BUXA.Use.ChargesLeft", { left: charges.remaining, max: charges.max })));
  if (outcome && outcome.action !== "none") parts.push(esc(L(`BUXA.Use.Outcome.${outcome.action}`)));
  return `<div class="bxf bxf-usecard" style="--c: var(--bxf-rarity-${esc(rarity)})">
  <div class="bxf-usecard__title">${esc(F("BUXA.Use.Title", { actor: actorName, item: itemName }))}</div>
  ${lines ? `<div class="bxf-usecard__lines">${lines}</div>` : ""}
  ${parts.length ? `<div class="bxf-usecard__meta">${parts.join(" · ")}</div>` : ""}
</div>`;
}
