const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * The tree editor's menus (board 61): the right-click menu for a node, a line or empty space, and the toolbar's
 * Add ▾ and ⋯ More. One open at a time; Escape, a click outside or picking an item closes it.
 * items: [{ label, icon?, key?, danger?, on?, sub?: [items], run?() } | { sep: true } | { title }]
 * openMenu(host, x, y, items, { back?, trigger?, onClose?, alignRight? }) — x / y in client pixels; the menu stays
 * inside `host`. back: the element that gets the keyboard focus again when the menu closes by Escape or by picking an
 * item; trigger: the button that opened it (a press on it does not count as "outside"); onClose: called once on close;
 * alignRight: x is the menu's right edge.
 */
let current = null;

/** Closes the open menu and drops its document listeners (a later menu must never be closed by a stale one). */
export function closeMenu() {
  current?.close();
  current = null;
}

function itemsHtml(items) {
  return items.map((it, i) => {
    if (it.sep) return '<div class="bxf-tm__sep" role="separator"></div>';
    if (it.title) return `<div class="bxf-tm__title">${esc(it.title)}</div>`;
    const cls = ["bxf-tm__item", it.on ? "is-on" : "", it.danger ? "is-danger" : "", it.sub ? "has-sub" : ""].filter(Boolean).join(" ");
    const inner = `<i class="${esc(it.icon ?? "")}" inert></i><span>${esc(it.label)}</span>${it.key ? `<kbd>${esc(it.key)}</kbd>` : ""}`;
    // An item with a submenu is a holder (a button cannot hold buttons); its list opens on hover or focus.
    if (it.sub) return `<div class="${cls}" role="menuitem" tabindex="0" aria-haspopup="menu">${inner}<b class="bxf-tm__more" aria-hidden="true">›</b><div class="bxf-tm bxf-tm--sub" role="menu">${itemsHtml(it.sub).replace(/data-i="/g, `data-i="${i}.`)}</div></div>`;
    return `<button type="button" class="${cls}" role="menuitem" data-i="${i}"${it.disabled ? " disabled" : ""}>${inner}</button>`;
  }).join("");
}

/** A submenu that would leave the window on the right opens to the left; one that would leave the host at the bottom moves up. */
function placeSubs(menu, box) {
  const doc = menu.ownerDocument;
  for (const sub of menu.querySelectorAll(".bxf-tm--sub")) {
    const holder = sub.parentElement.getBoundingClientRect();
    sub.style.display = "flex";
    const s = sub.getBoundingClientRect();
    sub.style.display = "";
    if (holder.right + s.width > doc.documentElement.clientWidth - 4) sub.classList.add("is-left");
    const over = holder.top + s.height - (box.bottom - 4);
    if (over > 0) sub.style.top = `${-6 - over}px`;
  }
}

export function openMenu(host, x, y, items, { back = null, trigger = null, onClose = null, alignRight = false } = {}) {
  closeMenu();
  const doc = host.ownerDocument;
  const menu = doc.createElement("div");
  menu.className = "bxf-tm";
  menu.setAttribute("role", "menu");
  menu.innerHTML = itemsHtml(items);
  host.append(menu);
  const box = host.getBoundingClientRect();
  const r = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(4, Math.min(x - box.left - (alignRight ? r.width : 0), box.width - r.width - 4))}px`;
  menu.style.top = `${Math.max(4, Math.min(y - box.top, box.height - r.height - 4))}px`;
  placeSubs(menu, box);
  const refocus = () => { if (back?.isConnected) back.focus({ preventScroll: true }); };
  const find = (path) => path.split(".").reduce((list, n, k, all) => (k === all.length - 1 ? list?.[Number(n)] : list?.[Number(n)]?.sub), items);
  menu.addEventListener("click", (e) => {
    const b = e.target.closest("[data-i]");
    if (!b || b.disabled) return;
    const it = find(b.dataset.i);
    if (!it || it.sub) return;
    e.stopPropagation();
    closeMenu();
    refocus();
    it.run?.();
  });
  // Close on the next press elsewhere, or on Escape (which then goes no further: the window stays open).
  // (A press on the button that opened it is left to that button, which closes it on its click.)
  const away = (e) => { if (!menu.contains(e.target) && !trigger?.contains(e.target)) closeMenu(); };
  const key = (e) => { if (e.key !== "Escape") return; e.stopPropagation(); e.preventDefault(); closeMenu(); refocus(); };
  doc.addEventListener("pointerdown", away, true);
  doc.addEventListener("keydown", key, true);
  current = { close: () => { menu.remove(); doc.removeEventListener("pointerdown", away, true); doc.removeEventListener("keydown", key, true); onClose?.(); } };
  menu.querySelector("button:not([disabled])")?.focus({ preventScroll: true });
  return menu;
}
