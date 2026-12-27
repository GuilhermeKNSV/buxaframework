/**
 * Pointer-driven sortable list (sheets R42). While dragging:
 * - a ghost copy of the row follows the pointer (lifted, slightly tilted);
 * - the row's slot stays as a placeholder and moves through the list;
 * - the other rows slide out of the way (FLIP animation) as the placeholder passes them;
 * - on drop the ghost flies into its slot; Escape cancels and flies back.
 * Reduced motion: no tilt, no sliding, instant drop. Works with mouse, pen and touch.
 *
 * @param {HTMLElement} root   window element (listeners are delegated here)
 * @param {object} o
 * @param {string} o.list      selector of the list container
 * @param {string} o.item      selector of an item inside it (must carry data-id via `idOf`)
 * @param {string} [o.handle]  selector of the drag handle (defaults to the whole item)
 * @param {(el: HTMLElement) => boolean} [o.canDrag]
 * @param {(el: HTMLElement) => string} o.idOf
 * @param {(ids: string[]) => void} o.onDrop   called with the new order when it changed
 * @param {"x"|"y"} [o.axis]   "x" for a row of items side by side
 * @param {{ listen: Function }} o.scope   lifecycle scope (all listeners are disposed with the window)
 */
export function makeSortable(root, { list, item, handle, canDrag = () => true, idOf, onDrop, scope, axis = "y" }) {
  const THRESHOLD = 5;
  let press = null;
  let drag = null;
  const reduced = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

  const rowsOf = (listEl) => [...listEl.querySelectorAll(`:scope > ${item}`)];

  function slide(listEl, mutate) {
    const rows = rowsOf(listEl).filter((r) => r !== drag?.ghost);
    const before = new Map(rows.map((r) => [r, r.getBoundingClientRect().top]));
    mutate();
    if (reduced()) return;
    for (const r of rows) {
      const dy = before.get(r) - r.getBoundingClientRect().top;
      if (Math.abs(dy) < 1) continue;
      r.animate([{ transform: `translateY(${dy}px)` }, { transform: "translateY(0)" }], { duration: 180, easing: "cubic-bezier(.2,.8,.2,1)" });
    }
  }

  function begin(e) {
    const { row, listEl, startX, startY } = press;
    const rect = row.getBoundingClientRect();
    // The ghost lives inside the window content (so the window's styles apply), absolutely positioned.
    const host = listEl.closest(".window-content") ?? root;
    const ghost = row.cloneNode(true);
    ghost.classList.add("bxf-sort-ghost");
    ghost.removeAttribute("data-attr");
    Object.assign(ghost.style, { position: "absolute", width: `${rect.width}px`, height: `${rect.height}px`, margin: "0", zIndex: "50", pointerEvents: "none" });
    host.append(ghost);
    row.classList.add("bxf-sort-placeholder");
    const order = rowsOf(listEl).map(idOf);
    drag = { row, listEl, ghost, host, dx: startX - rect.left, dy: startY - rect.top, order, pointerId: e.pointerId };
    placeGhost(e.clientX, e.clientY);
    root.classList.add("bxf-sorting");
    if (!reduced()) ghost.animate([{ transform: "scale(1) rotate(0deg)" }, { transform: "scale(1.02) rotate(-0.6deg)" }], { duration: 120, fill: "forwards" });
  }

  /** Client coordinates → position inside the host (accounts for its scroll). */
  function placeGhost(clientX, clientY) {
    const { ghost, host, dx, dy } = drag;
    const h = host.getBoundingClientRect();
    ghost.style.left = `${clientX - dx - h.left + host.scrollLeft}px`;
    ghost.style.top = `${clientY - dy - h.top + host.scrollTop}px`;
  }

  function move(e) {
    const { listEl, row } = drag;
    placeGhost(e.clientX, e.clientY);
    const others = rowsOf(listEl).filter((r) => r !== row);
    let target = null;
    for (const r of others) {
      const b = r.getBoundingClientRect();
      if (axis === "x" ? e.clientX < b.left + b.width / 2 : e.clientY < b.top + b.height / 2) { target = r; break; }
    }
    const next = target ?? null;
    if (row.nextElementSibling === next || (next === null && row === rowsOf(listEl).at(-1))) return;
    slide(listEl, () => listEl.insertBefore(row, next));
    autoScroll(e);
  }

  function autoScroll(e) {
    const scroller = drag.listEl.closest(".bxf-ps__panel, [data-set-main], .window-content");
    if (!scroller) return;
    const b = scroller.getBoundingClientRect();
    if (e.clientY < b.top + 30) scroller.scrollTop -= 12;
    else if (e.clientY > b.bottom - 30) scroller.scrollTop += 12;
  }

  async function finish(cancel) {
    const d = drag;
    drag = null;
    root.classList.remove("bxf-sorting");
    if (cancel) {
      const byId = new Map(rowsOf(d.listEl).map((r) => [idOf(r), r]));
      slide(d.listEl, () => { for (const id of d.order) d.listEl.append(byId.get(id)); });
    }
    if (!reduced()) {
      const h = d.host.getBoundingClientRect();
      const to = d.row.getBoundingClientRect();
      await d.ghost.animate([
        { transform: "scale(1.02) rotate(-0.6deg)", left: d.ghost.style.left, top: d.ghost.style.top },
        { transform: "scale(1) rotate(0deg)", left: `${to.left - h.left + d.host.scrollLeft}px`, top: `${to.top - h.top + d.host.scrollTop}px` }
      ], { duration: 160, easing: "cubic-bezier(.2,.8,.2,1)", fill: "forwards" }).finished.catch(() => {});
    }
    d.ghost.remove();
    d.row.classList.remove("bxf-sort-placeholder");
    const ids = rowsOf(d.listEl).map(idOf);
    if (!cancel && ids.join() !== d.order.join()) onDrop(ids);
  }

  scope.listen(root, "pointerdown", (e) => {
    if (e.button !== 0 || drag) return;
    const grab = e.target.closest?.(handle ?? item);
    const row = grab?.closest(item);
    const listEl = row?.closest(list);
    if (!row || !listEl || !root.contains(listEl) || !canDrag(row)) return;
    if (!handle && e.target.closest("button, input, select, a")) return;
    press = { row, listEl, startX: e.clientX, startY: e.clientY };
  });
  scope.listen(root.ownerDocument ?? document, "pointermove", (e) => {
    if (press && !drag) {
      if (Math.hypot(e.clientX - press.startX, e.clientY - press.startY) < THRESHOLD) return;
      begin(e);
    }
    if (drag) { e.preventDefault(); move(e); }
  });
  scope.listen(root.ownerDocument ?? document, "pointerup", () => {
    press = null;
    if (drag) finish(false);
  });
  scope.listen(root.ownerDocument ?? document, "keydown", (e) => {
    if (e.key === "Escape" && drag) { e.stopPropagation(); press = null; finish(true); }
  });
  // A drag never starts a native text/image drag.
  scope.listen(root, "dragstart", (e) => { if (press || drag) e.preventDefault(); });
}
