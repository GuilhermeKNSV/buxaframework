import { openPopover } from "./popover.mjs";
import { catalog } from "./gives.mjs";

/**
 * The Give picker (board 65 A): everything an item, skill or tree node can give, grouped, each with its icon;
 * typing filters at once, Enter takes the first match. One picker for the item configuration and the tree editor.
 * opts: { root (window element), anchor, scope, current (target | null), title, onPick(entry), things (label) }
 * things: the item configuration also offers "Things" (another item, a skill, an effect): entry.thing = kind.
 */
export function openGivePicker({ root, anchor, scope, current = null, title, onPick, things = null }) {
  const cat = catalog();
  const extra = things ? [thingsGroup(things)] : [];
  const html = givePickerHtml(cat, current, title, extra);
  const byValue = new Map([...cat.groups, ...extra].flatMap((g) => g.entries).map((e) => [e.value, e]));
  const close = openPopover(root, anchor, html, {
    scope, className: "bxf-pop--give",
    onClick: (b, done) => { const e = byValue.get(b.dataset.pop); done(); if (e) onPick(e); }
  });
  const pop = root.querySelector(".bxf-pop--give");
  const input = pop?.querySelector("[data-give-search]");
  if (!pop || !input) return close;
  input.focus({ preventScroll: true });
  input.addEventListener("input", () => {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    for (const t of pop.querySelectorAll(".bxf-give__tile")) t.hidden = !words.every((w) => t.dataset.words.includes(w));
    for (const g of pop.querySelectorAll("[data-grp]")) g.hidden = !g.querySelector(".bxf-give__tile:not([hidden])");
  });
  input.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter") return;
    ev.preventDefault();
    pop.querySelector(".bxf-give__tile:not([hidden])")?.click();
  });
  return close;
}

/** The picker's markup (also used by the preview tool). */
export function givePickerHtml(cat, current, title, extra = []) {
  const on = current ? cat.find(current)?.value : "";
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const tile = (e) => `<button type="button" class="bxf-give__tile${e.value === on ? " is-on" : ""}" data-pop="${esc(e.value)}" data-words="${esc(`${e.label} ${e.sub}`.toLowerCase())}" style="--gc: ${esc(e.color)}">`
    + `<span class="bxf-giveic"><img src="${esc(e.icon)}" alt=""></span><span class="bxf-give__name"><b>${esc(e.label)}</b><small>${esc(e.sub)}</small></span></button>`;
  const groups = [...cat.groups, ...extra].map((g) => `<section class="bxf-give__grp" data-grp><span class="bxf-give__cap">${esc(g.label)}</span><div class="bxf-give__tiles">${g.entries.map(tile).join("")}</div></section>`).join("");
  const html = `<div class="bxf-give"><label class="bxf-give__search"><i class="fa-solid fa-magnifying-glass" inert></i><input type="search" data-give-search placeholder="${esc(title)}" aria-label="${esc(title)}"></label><div class="bxf-give__list">${groups}</div></div>`;
  return html;
}

/** labels: { cap, item, skill, effect, sub } */
export function thingsGroup(labels) {
  const e = (kind, icon) => ({ value: `thing:${kind}`, thing: kind, label: labels[kind], sub: labels.sub, icon: `icons/svg/${icon}.svg`, color: "#d9b25a" });
  return { id: "things", label: labels.cap, entries: [e("item", "item-bag"), e("skill", "upgrade"), e("effect", "daze"), ...(labels.resource ? [e("resource", "aura")] : [])] };
}
