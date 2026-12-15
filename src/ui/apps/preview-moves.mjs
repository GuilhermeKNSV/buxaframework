import { blockOrder } from "../../core/items/writing.mjs";

/**
 * Moving things on Configure's preview card (board 118 A; owner 2026-12-12: "click and drag stuff to move around,
 * dividers etc", "unbox: put it wherever I want").
 * - A decoration (divider, symbols, text, spacer) is dragged between the card's parts; an unboxed one anywhere.
 * - A whole part (dice, bonuses, powers, charges, description…) is dragged above or below the others; an unboxed one
 *   anywhere. Its order and place are stored on the item (rules.layout).
 * o: { scope, get, set, cardOf, dockPen() → the pen / eraser is on, editingHas(node) }
 */
export function wirePreviewMoves(root, { scope, get, set, cardOf, dockPen, editingHas, doc = globalThis.document }) {
  const pct = (v) => Math.round(Math.min(100, Math.max(0, v)) * 10) / 10;
  /** Where an element's centre is, in % of a box (the card, or the card's body for a part). */
  const placeOf = (el, box) => {
    const r = box.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    return { x: pct(((b.left + b.width / 2 - r.left) / r.width) * 100), y: pct(((b.top + b.height / 2 - r.top) / r.height) * 100) };
  };
  const layout = () => ({ ...(get().layout ?? {}) });
  const setLayout = (next) => {
    const out = { ...next };
    if (out.free && !Object.keys(out.free).length) delete out.free;
    const { layout: _old, ...rest } = get();
    set(Object.keys(out).length ? { ...rest, layout: out } : rest);
  };

  // ---- decorations ----------------------------------------------------------------------------------------
  /** The drop slots: the start of each part (its anchor) and after each boxed decoration. → [{ place, after, y }] */
  function slots(card, skipId) {
    const out = [];
    for (const a of card.querySelectorAll("[data-pe-place]")) {
      const place = a.dataset.pePlace;
      out.push({ place, after: null, y: a.getBoundingClientRect().top });
      let n = a.nextElementSibling;
      while (n?.matches?.("[data-pe='deco']")) {
        if (n.dataset.peId !== skipId) out.push({ place, after: n.dataset.peId, y: n.getBoundingClientRect().bottom });
        n = n.nextElementSibling;
      }
    }
    return out;
  }
  const nearest = (list, y) => list.reduce((best, s) => (!best || Math.abs(s.y - y) < Math.abs(best.y - y) ? s : best), null);
  function putDeco(list, d, slot) {
    let i = slot.after ? list.findIndex((x) => x.id === slot.after) + 1 : list.findIndex((x) => x.place === slot.place && !x.free);
    if (i < 0 || (slot.after && i === 0)) i = list.length;
    list.splice(i, 0, { ...d, place: slot.place });
  }
  function moveDeco(id, slot) {
    const list = [...(get().decorations ?? [])];
    const from = list.findIndex((d) => d.id === id);
    if (from < 0) return;
    const [d] = list.splice(from, 1);
    putDeco(list, d, slot);
    set({ ...get(), decorations: list });
  }
  /** A new decoration at the slot nearest to y. → its id */
  function addDeco(kind, y, id, text) {
    const card = cardOf();
    const slot = card ? nearest(slots(card, null), y) : null;
    if (!slot) return null;
    const d = { id, kind, place: slot.place, ...(kind === "text" ? { text } : {}), ...(kind === "symbols" ? { glyph: "✦", count: 3 } : {}) };
    const list = [...(get().decorations ?? [])];
    putDeco(list, d, slot);
    set({ ...get(), decorations: list });
    return id;
  }

  // ---- parts ---------------------------------------------------------------------------------------------------
  /** The parts in line, top to bottom as they show. */
  const inLine = (card) => [...card.querySelectorAll(".bxf-card__body > [data-blk]:not(.is-free)")].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
  function orderWith(key, index) {
    const shown = inLine(cardOf()).map((b) => b.dataset.blk).filter((k) => k !== key);
    shown.splice(Math.max(0, Math.min(index, shown.length)), 0, key);
    const rest = blockOrder(get()).filter((k) => !shown.includes(k));
    setLayout({ ...layout(), order: [...shown, ...rest] });
  }
  function stepBlock(key, delta) {
    const shown = inLine(cardOf()).map((b) => b.dataset.blk);
    const i = shown.indexOf(key);
    if (i >= 0) orderWith(key, i + delta);
  }
  function unboxBlock(key, el) {
    const free = { ...(layout().free ?? {}) };
    if (free[key]) delete free[key];
    else free[key] = placeOf(el, el.parentElement);
    setLayout({ ...layout(), free });
  }

  // ---- dragging ------------------------------------------------------------------------------------------------
  let drag = null;
  scope.listen(root, "pointerdown", (e) => {
    if (e.button !== 0 || dockPen() || editingHas(e.target)) return;
    const deco = e.target.closest?.(".bxf-config-preview__card [data-pe='deco']");
    const blk = deco ? null : e.target.closest?.(".bxf-config-preview__card [data-blk]");
    const el = deco ?? blk;
    if (!el || e.target.closest("[contenteditable]")) return;
    // No text selection or browser drag of the words: the press may become a move.
    e.preventDefault();
    doc.getSelection()?.removeAllRanges();
    drag = { el, deco: Boolean(deco), key: deco ? deco.dataset.peId : blk.dataset.blk, x: e.clientX, y: e.clientY, on: false, free: el.classList.contains("is-free"), line: null, to: null };
  });
  scope.listen(root, "pointermove", (e) => {
    if (!drag) return;
    if (!drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
    const card = cardOf();
    if (!card) return;
    if (!drag.on) { drag.on = true; drag.el.classList.add("is-pe-drag"); drag.el.setPointerCapture?.(e.pointerId); doc.getSelection()?.removeAllRanges(); }
    if (drag.free) {
      const r = drag.el.offsetParent?.getBoundingClientRect() ?? card.getBoundingClientRect();
      drag.el.style.left = `${pct(((e.clientX - r.left) / r.width) * 100)}%`;
      drag.el.style.top = `${pct(((e.clientY - r.top) / r.height) * 100)}%`;
      return;
    }
    const cr = card.getBoundingClientRect();
    if (drag.deco) {
      drag.to = nearest(slots(card, drag.key), e.clientY);
      if (drag.to) showLine(card, drag.to.y - cr.top);
      return;
    }
    // A part: between the other parts in line.
    const others = inLine(card).filter((b) => b !== drag.el);
    let i = others.findIndex((b) => { const r = b.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
    if (i < 0) i = others.length;
    drag.to = i;
    const y = i < others.length ? others[i].getBoundingClientRect().top - 5 : (others[others.length - 1]?.getBoundingClientRect().bottom ?? cr.top) + 5;
    showLine(card, y - cr.top);
  });
  function showLine(card, top) {
    if (!drag.line) { drag.line = doc.createElement("div"); drag.line.className = "bxf-pe-line"; card.append(drag.line); }
    drag.line.style.top = `${top}px`;
  }
  const end = (e) => {
    if (!drag) return;
    const d = drag;
    drag = null;
    d.line?.remove();
    d.el.classList.remove("is-pe-drag");
    if (!d.on || !e) return;
    if (d.free) {
      const box = d.el.offsetParent ?? cardOf();
      const r = box.getBoundingClientRect();
      const place = { x: pct(((e.clientX - r.left) / r.width) * 100), y: pct(((e.clientY - r.top) / r.height) * 100) };
      if (d.deco) {
        const list = [...(get().decorations ?? [])];
        const i = list.findIndex((x) => x.id === d.key);
        if (i >= 0) { list[i] = { ...list[i], free: place }; set({ ...get(), decorations: list }); }
      } else setLayout({ ...layout(), free: { ...(layout().free ?? {}), [d.key]: place } });
    } else if (d.deco && d.to) moveDeco(d.key, d.to);
    else if (!d.deco && d.to !== null) orderWith(d.key, d.to);
  };
  scope.listen(root, "dragstart", (e) => { if (e.target.closest?.(".bxf-config-preview__card") && !editingHas(e.target)) e.preventDefault(); });
  scope.listen(root, "pointerup", end);
  scope.listen(root, "pointercancel", () => end(null));

  return { placeOf, stepBlock, unboxBlock, addDeco };
}
