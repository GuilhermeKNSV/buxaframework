const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * The tree editor's menus (board 61): the right-click menu for a node, a line or empty space, and the toolbar's
 * Add ▾ and ⋯ More. One open at a time; Escape, a click outside or picking an item closes it.
 * items: [{ label, icon?, key?, danger?, on?, sub?: [items], run?() } | { sep: true } | { title }]
 * openMenu(host, x, y, items) — x / y in client pixels; the menu stays inside `host`.
 */
let current = null;

export function closeMenu() {
  current?.remove();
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

export function openMenu(host, x, y, items) {
  closeMenu();
  const doc = host.ownerDocument;
  const menu = doc.createElement("div");
  menu.className = "bxf-tm";
  menu.setAttribute("role", "menu");
  menu.innerHTML = itemsHtml(items);
  host.append(menu);
  const box = host.getBoundingClientRect();
  const r = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(4, Math.min(x - box.left, box.width - r.width - 4))}px`;
  menu.style.top = `${Math.max(4, Math.min(y - box.top, box.height - r.height - 4))}px`;
  current = menu;
  const find = (path) => path.split(".").reduce((list, n, k, all) => (k === all.length - 1 ? list?.[Number(n)] : list?.[Number(n)]?.sub), items);
  menu.addEventListener("click", (e) => {
    const b = e.target.closest("[data-i]");
    if (!b || b.disabled) return;
    const it = find(b.dataset.i);
    if (!it || it.sub) return;
    e.stopPropagation();
    closeMenu();
    it.run?.();
  });
  // Close on the next click elsewhere, on Escape, or when the pointer leaves for a while.
  const away = (e) => { if (!menu.contains(e.target)) { closeMenu(); doc.removeEventListener("pointerdown", away, true); doc.removeEventListener("keydown", key, true); } };
  const key = (e) => { if (e.key === "Escape") { e.stopPropagation(); closeMenu(); doc.removeEventListener("pointerdown", away, true); doc.removeEventListener("keydown", key, true); } };
  doc.addEventListener("pointerdown", away, true);
  doc.addEventListener("keydown", key, true);
  menu.querySelector("button:not([disabled])")?.focus({ preventScroll: true });
  return menu;
}
