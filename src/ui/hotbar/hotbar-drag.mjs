/**
 * Carrying a shortcut (hotbar-hud R12; owner 2026-12-23): onto another slot swaps them, onto a page's name opens that
 * page, off the bar takes it away. A press that did not move is a click, and only counts when it is let go on the slot
 * it began on. A locked bar only clicks.
 * deps: { doc, win, root() → element, locked(), click(slotEl), openPage(tabId), drop({ from, tab, key }), remove({ from }) , idle() }
 * from: { tab, key } → { start(slotEl, event, tab), active() , repaint() }
 */
const STEP = 6;
const HOLD = 350;

export function createHotbarDrag({ doc, win, root, locked, click, openPage, drop, remove, idle }) {
  let held = null;
  const slotAt = (x, y) => doc.elementFromPoint(x, y)?.closest?.("[data-hb-slot]") ?? null;
  const light = (el) => {
    root()?.querySelectorAll(".is-target").forEach((x) => x.classList.remove("is-target"));
    el?.classList.add("is-target");
  };

  function repaint() {
    if (!held?.ghost) return;
    const el = held.tab === held.page ? root()?.querySelector(`[data-hb-slot="${held.key}"]`) : null;
    el?.classList.add("is-dragged");
  }

  function start(slotEl, e, tab) {
    const from = { x: e.clientX, y: e.clientY };
    held = { slotEl, tab, page: tab, key: slotEl.dataset.hbSlot, ghost: null, timer: 0, over: "" };
    const end = () => {
      doc.removeEventListener("pointermove", move);
      doc.removeEventListener("pointerup", up);
      doc.removeEventListener("pointercancel", stop);
      doc.removeEventListener("keydown", key, true);
      win.clearTimeout(held?.timer);
      held?.ghost?.remove();
      root()?.querySelectorAll(".is-dragged").forEach((x) => x.classList.remove("is-dragged"));
      light(null);
      const was = held;
      held = null;
      return was;
    };
    const stop = () => { if (end()?.ghost) idle(); };
    const key = (ev) => { if (ev.key === "Escape" && held?.ghost) { ev.stopPropagation(); ev.preventDefault(); stop(); } };
    const move = (ev) => {
      if (!held.ghost) {
        if (locked() || Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < STEP) return;
        const g = doc.createElement("div");
        g.className = "bxf bxf-hb-ghost";
        g.style.setProperty("--c", slotEl.style.getPropertyValue("--c"));
        const img = slotEl.querySelector("img");
        if (img) g.append(img.cloneNode());
        doc.body.append(g);
        held.ghost = g;
        repaint();
      }
      held.ghost.style.transform = `translate(${ev.clientX - 26}px, ${ev.clientY - 26}px)`;
      const under = doc.elementFromPoint(ev.clientX, ev.clientY);
      light(under?.closest?.("[data-hb-slot]"));
      held.ghost.classList.toggle("is-out", !root()?.contains(under));
      // Held over a page's name: that page opens, the shortcut stays in hand.
      const over = under?.closest?.("[data-hb-tab]")?.dataset.hbTab ?? "";
      if (over === held.over) return;
      win.clearTimeout(held.timer);
      held.over = over;
      if (over && over !== held.page) held.timer = win.setTimeout(() => { if (held) { held.page = over; openPage(over); } }, HOLD);
    };
    const up = (ev) => {
      const target = slotAt(ev.clientX, ev.clientY);
      const inside = root()?.contains(doc.elementFromPoint(ev.clientX, ev.clientY));
      const d = end();
      if (!d.ghost) { if (target && target.dataset.hbSlot === d.key) click(target); return; }
      const src = { tab: d.tab, key: d.key };
      if (target && (d.page !== d.tab || target.dataset.hbSlot !== d.key)) return drop({ from: src, tab: d.page, key: target.dataset.hbSlot });
      if (!inside) return remove({ from: src });
      idle();
    };
    doc.addEventListener("pointermove", move);
    doc.addEventListener("pointerup", up);
    doc.addEventListener("pointercancel", stop);
    doc.addEventListener("keydown", key, true);
  }
  return { start, active: () => Boolean(held?.ghost), repaint };
}
