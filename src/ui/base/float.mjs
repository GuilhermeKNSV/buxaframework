import { esc } from "../../core/html.mjs";
import { onEscape } from "./escape-stack.mjs";

/**
 * A small box beside the pointer or a button (shop prices, playlists). One is open at a time; it closes on Escape, a
 * press outside or close(). It grows from where it was asked for and leaves clicks alone while it goes away.
 * at: { left, right, top, bottom } (a rect, or pointAt(event)) · kind: its own class on top of the shared look
 * → { el, close, place, hold(task) (something opened on top: presses there are not "outside") }
 */
let open = null;
export const closeFloat = () => open?.();
export const pointAt = (e) => ({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY });

export function floatBox({ env, at, label, kind = "bxf-float", onClose = () => {} }) {
  closeFloat();
  const doc = env.document;
  const el = doc.createElement("div");
  el.className = `bxf bxf-k ${kind}`;
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", label);
  doc.body.append(el);
  let held = false;
  const outside = (e) => { if (!held && !el.contains(e.target) && !e.target.closest?.(".bxf-imenu, .bxf-colpick")) close(); };
  const keys = (e) => { if (e.key === "Escape" && !held) { e.stopPropagation(); e.preventDefault(); close(); } };
  const close = () => {
    if (open !== close) return;
    open = null;
    doc.removeEventListener("pointerdown", outside, true);
    doc.removeEventListener("keydown", keys, true);
    offEscape();
    el.classList.add("is-out");
    env.setTimeout(() => el.remove(), 130);
    onClose();
  };
  open = close;
  // Escape closes this box, not the window behind it.
  const offEscape = onEscape(() => { if (held) return false; close(); return true; });
  doc.addEventListener("pointerdown", outside, true);
  doc.addEventListener("keydown", keys, true);
  const place = () => {
    const { offsetWidth: w, offsetHeight: h } = el;
    // Beside it, on whichever side has room; the sidebar's own boxes open to the left.
    const right = at.right + 8 + w <= env.innerWidth - 8;
    const left = right ? at.right + 8 : Math.max(8, at.left - 8 - w);
    const top = Math.max(8, Math.min(at.top - 10, env.innerHeight - h - 8));
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
    el.style.transformOrigin = `${right ? "0" : "100%"} ${Math.round(Math.max(0, Math.min(h, at.top - top)))}px`;
  };
  return { el, close, place, hold: async (task) => { held = true; try { return await task(); } finally { held = false; } } };
}

/**
 * A right-click menu in the same look. items: [{ act, label, value?, danger?, off?, html? (a control of its own) } | "-"]
 * pick(act, at, box): the row's work; a row that opens another box simply opens it (this one closes).
 */
export function floatMenu({ env, at, title, items, pick, onInput = null, back = null }) {
  const box = floatBox({ env, at, label: title, kind: "bxf-float is-menu", onClose: () => back?.focus?.({ preventScroll: true }) });
  const { el } = box;
  el.setAttribute("role", "menu");
  el.innerHTML = `<b class="bxf-float__title">${esc(title)}</b>${items.filter(Boolean).map((i) => (i === "-" ? '<hr class="bxf-float__line">'
    : i.html ? `<div class="bxf-float__row is-own"><span>${esc(i.label)}</span>${i.html}</div>`
    : `<button type="button" role="menuitem" class="bxf-float__row${i.danger ? " is-danger" : ""}" data-pick="${esc(i.act)}"${i.off ? " disabled" : ""}><span>${esc(i.label)}</span>${i.value ? `<small>${esc(i.value)}</small>` : ""}</button>`)).join("")}`;
  el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-pick]");
    if (!b) return;
    const from = b.getBoundingClientRect();
    box.close();
    pick(b.dataset.pick, { left: from.left, right: from.right, top: from.top + 10, bottom: from.bottom });
  });
  if (onInput) el.addEventListener("input", (e) => onInput(e.target));
  el.addEventListener("keydown", (e) => {
    const rows = [...el.querySelectorAll("[data-pick]:not(:disabled)")];
    const i = rows.indexOf(el.ownerDocument.activeElement);
    const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: -1 }[e.key];
    if (to === undefined || e.target.matches("input")) return;
    e.preventDefault();
    rows.at(to >= rows.length ? 0 : to)?.focus();
  });
  el.addEventListener("contextmenu", (e) => e.preventDefault());
  box.place();
  el.querySelector("[data-pick]:not(:disabled)")?.focus({ preventScroll: true });
  return box;
}
