/**
 * The one right-click menu (owner pick board 34 B, without the icon square): a small card that names the item
 * (rarity colour, type) above its actions. Used by the inventory, the hotbar and items on the ground.
 * - Opens beside the right-clicked thing (flips to the other side or above when there is no room), never at the top
 *   of the screen; that thing gets a gold focus ring while the menu is open.
 * - Closes on a click outside, Escape, scrolling or the window losing focus.
 * - Keyboard: arrows move, Enter picks, Escape closes.
 * - Grows out of the item with the actions arriving one after another (reduced motion: no animation).
 *
 * openItemMenu({ doc, anchor: Element | DOMRect, title, subtitle, color, entries }) → Promise<key | null>
 * entries: [{ key, label, icon?, kbd?, detail?, danger?, disabled? } | "-"]; null entries are skipped.
 */
const ICONS = {
  equip: '<path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6z"/>',
  unequip: '<path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6zM9 12h6"/>',
  use: '<path d="M5 12l4 4 10-10"/>',
  recharge: '<path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5"/>',
  drop: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  split: '<path d="M6 4v6a6 6 0 0 0 6 6M18 4v6a6 6 0 0 1-6 6v4"/>',
  hotbar: '<path d="M4 7h16M4 12h16M4 17h10"/>',
  unhotbar: '<path d="M4 7h16M4 12h10M15 15l5 5M20 15l-5 5"/>',
  show: '<path d="M4 5h16v11H10l-6 4z"/>',
  open: '<path d="M7 3h8l4 4v14H7zM15 3v4h4"/>',
  delete: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
  bag: '<path d="M7 8V6a5 5 0 0 1 10 0v2M5 8h14l-1 13H6z"/>',
  repair: '<path d="M14 6a4 4 0 0 0 5 5L11 19a2 2 0 0 1-3-3z"/>',
  roll: '<rect x="5" y="5" width="14" height="14" rx="3"/><circle cx="9" cy="9" r="1"/><circle cx="15" cy="15" r="1"/><circle cx="15" cy="9" r="1"/><circle cx="9" cy="15" r="1"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  sort: '<path d="M7 5v14M4 16l3 3 3-3M14 7h6M14 12h4M14 17h2"/>'
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
let current = null;

export function closeItemMenu() { current?.(null); }

export function openItemMenu({ doc = globalThis.document, anchor, title = "", subtitle = "", color = "var(--bxf-accent)", entries = [] }) {
  closeItemMenu();
  const win = doc.defaultView ?? globalThis;
  const reduced = win.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  const list = entries.filter((e) => e);
  return new Promise((resolve) => {
    const m = doc.createElement("div");
    m.className = "bxf bxf-imenu";
    m.setAttribute("role", "menu");
    m.style.setProperty("--c", color);
    let i = 0;
    const rows = list.map((e) => {
      if (e === "-") return '<div class="bxf-imenu__sep" role="separator"></div>';
      const icon = ICONS[e.icon] ? `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[e.icon]}</svg>` : '<span class="bxf-imenu__noicon"></span>';
      return `<button type="button" role="menuitem" class="bxf-imenu__row${e.danger ? " is-danger" : ""}" data-k="${esc(e.key)}" style="--i:${i++}" ${e.disabled ? "disabled" : ""}>${icon}<span class="bxf-imenu__text"><span>${esc(e.label)}</span>${e.detail ? `<small>${esc(e.detail)}</small>` : ""}</span>${e.kbd ? `<kbd>${esc(e.kbd)}</kbd>` : ""}</button>`;
    }).join("");
    m.innerHTML = `${title ? `<div class="bxf-imenu__head"><b>${esc(title)}</b>${subtitle ? `<small>${esc(subtitle)}</small>` : ""}</div>` : ""}<div class="bxf-imenu__rows">${rows}</div>`;
    doc.body.append(m);

    // Place it beside the anchor: right, else left; aligned to its top, kept inside the window.
    const a = anchor instanceof win.Element ? anchor.getBoundingClientRect() : anchor;
    const r = m.getBoundingClientRect();
    const vw = win.innerWidth;
    const vh = win.innerHeight;
    let left = a.right + 8;
    let side = "right";
    if (left + r.width > vw - 8) { left = a.left - r.width - 8; side = "left"; }
    if (left < 8) { left = Math.max(8, Math.min(vw - r.width - 8, a.left)); side = "below"; }
    let top = side === "below" ? a.bottom + 8 : a.top - 4;
    if (top + r.height > vh - 8) top = side === "below" ? a.top - r.height - 8 : vh - r.height - 8;
    top = Math.max(8, top);
    Object.assign(m.style, { left: `${Math.round(left)}px`, top: `${Math.round(top)}px` });
    m.dataset.side = side;
    if (!reduced) m.classList.add("is-in");

    const ring = anchor instanceof win.Element ? anchor : null;
    ring?.classList.add("bxf-imenu-focus");
    const buttons = () => [...m.querySelectorAll(".bxf-imenu__row:not(:disabled)")];
    buttons()[0]?.focus({ preventScroll: true });

    const done = (key) => {
      if (current !== done) return;
      current = null;
      ring?.classList.remove("bxf-imenu-focus");
      doc.removeEventListener("pointerdown", outside, true);
      doc.removeEventListener("keydown", keys, true);
      win.removeEventListener("wheel", close, true);
      win.removeEventListener("blur", close);
      win.removeEventListener("resize", close);
      if (reduced) m.remove();
      else { m.classList.add("is-out"); win.setTimeout(() => m.remove(), 120); }
      resolve(key);
    };
    const close = () => done(null);
    const outside = (e) => { if (!m.contains(e.target)) done(null); };
    const keys = (e) => {
      if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); return done(null); }
      const all = buttons();
      const at = all.indexOf(doc.activeElement);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        all[(at + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length]?.focus();
      }
    };
    m.addEventListener("click", (e) => { const b = e.target.closest(".bxf-imenu__row"); if (b && !b.disabled) done(b.dataset.k); });
    m.addEventListener("contextmenu", (e) => e.preventDefault());
    current = done;
    // Next tick: the right-click that opened it must not close it.
    win.setTimeout(() => {
      if (current !== done) return;
      doc.addEventListener("pointerdown", outside, true);
      doc.addEventListener("keydown", keys, true);
      win.addEventListener("wheel", close, true);
      win.addEventListener("blur", close);
      win.addEventListener("resize", close);
    }, 0);
  });
}
