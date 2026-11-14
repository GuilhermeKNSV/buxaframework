/**
 * Character picture slots (owner 2026-11-14), shared by Character images and the Looks window: token, full body and
 * showcase are fixed places; drag a picture onto another slot and the two trade places (they fly across), and
 * several pictures picked at once (Ctrl + click in the Image Library) fill the slots in order.
 */

/** Several picked pictures → slot key → path, in the slots' order on screen (empty slots first is not needed). */
export function fillSlots(keys, paths) {
  const out = {};
  keys.forEach((k, i) => { if (paths[i]) out[k] = paths[i]; });
  return out;
}

/** Two slots trade pictures. values: { key: path } → the new values (other keys untouched). */
export function swapSlots(values, a, b) {
  if (a === b || !(a in values) || !(b in values)) return { ...values };
  return { ...values, [a]: values[b], [b]: values[a] };
}

/**
 * Drag a picture from one slot onto another. A short press stays a click (the slot's own action). The picture
 * follows the pointer; the slot under it lights up; letting go there swaps them, with both pictures flying across.
 * o: { root, slot: selector of a slot (has data-slot="key"), picture(slotEl) → the element that moves (null: empty),
 *      frame(slotEl) → the box a picture lands in, onSwap(a, b), reduced() } → stop()
 */
export function wirePictureSlots({ root, slot, picture, frame = (el) => el, onSwap, reduced = () => false }) {
  const doc = root.ownerDocument;
  let drag = null;

  const down = (e) => {
    if (e.button !== 0) return;
    const from = e.target.closest?.(slot);
    const pic = from && picture(from);
    // Only the picture itself is a handle (the slot's buttons stay buttons).
    if (!pic || !root.contains(from) || !frame(from)?.contains(e.target)) return;
    drag = { from, pic, x: e.clientX, y: e.clientY, ghost: null, over: null, id: e.pointerId };
  };

  const move = (e) => {
    // The window closed: stop listening.
    if (!root.isConnected) return stop();
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      const r = drag.pic.getBoundingClientRect();
      const g = drag.pic.cloneNode(true);
      g.classList.add("bxf-slot-ghost");
      Object.assign(g.style, { position: "fixed", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: "0", zIndex: "10000", pointerEvents: "none" });
      doc.body.append(g);
      drag.ghost = g;
      drag.r = r;
      drag.from.classList.add("is-lifted");
    }
    drag.ghost.style.transform = `translate(${e.clientX - drag.x}px, ${e.clientY - drag.y}px) scale(0.9) rotate(-3deg)`;
    const under = doc.elementFromPoint(e.clientX, e.clientY)?.closest?.(slot);
    const over = under && root.contains(under) && under !== drag.from ? under : null;
    if (over !== drag.over) { drag.over?.classList.remove("is-drop"); over?.classList.add("is-drop"); drag.over = over; }
  };

  const up = async (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (!d.ghost) return;
    // The click that ends a drag is not a click on the slot.
    const eat = (ev) => { ev.stopImmediatePropagation(); ev.preventDefault(); };
    root.addEventListener("click", eat, { capture: true, once: true });
    setTimeout(() => root.removeEventListener("click", eat, { capture: true }), 0);
    d.from.classList.remove("is-lifted");
    d.over?.classList.remove("is-drop");
    const target = d.over;
    if (!target) {
      // Back home.
      await d.ghost.animate([{ transform: d.ghost.style.transform }, { transform: "none" }], { duration: reduced() ? 1 : 200, easing: "cubic-bezier(.2, .9, .3, 1)" }).finished.catch(() => {});
      d.ghost.remove();
      return;
    }
    d.ghost.remove();
    const done = await flySwap(picture(d.from), picture(target), frame(d.from).getBoundingClientRect(), frame(target).getBoundingClientRect(), reduced());
    // The caller swaps the pictures (or redraws); then the flying copies go and the real pictures show.
    await onSwap(d.from.dataset.slot, target.dataset.slot);
    done();
  };

  // The browser's own image dragging would take the pointer away.
  const noNative = (e) => { if (e.target.closest?.(slot)) e.preventDefault(); };
  function stop() { root.removeEventListener("pointerdown", down); root.removeEventListener("dragstart", noNative); doc.removeEventListener("pointermove", move); doc.removeEventListener("pointerup", up); }
  root.addEventListener("dragstart", noNative);
  root.addEventListener("pointerdown", down);
  doc.addEventListener("pointermove", move);
  doc.addEventListener("pointerup", up);
  return stop;
}

/**
 * Both pictures fly to each other's place as copies above everything (the slots clip their pictures), the real ones
 * hidden meanwhile. → done(): removes the copies and shows the real pictures again (after the caller swapped them).
 */
export async function flySwap(a, b, ra, rb, reduced = false) {
  const pics = [a, b].filter(Boolean);
  if (reduced || !pics.length) return () => {};
  const doc = pics[0].ownerDocument;
  const copy = (el, r) => {
    const c = el.cloneNode(true);
    c.removeAttribute("hidden");
    Object.assign(c.style, { position: "fixed", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: "0", zIndex: "10000", pointerEvents: "none", objectFit: "cover" });
    doc.body.append(c);
    el.style.visibility = "hidden";
    return c;
  };
  const to = (from, dest) => `translate(${dest.left - from.left}px, ${dest.top - from.top}px) scale(${dest.width / (from.width || 1)}, ${dest.height / (from.height || 1)})`;
  const opts = { duration: 280, easing: "cubic-bezier(.2, .9, .3, 1)", fill: "forwards" };
  const copies = [];
  const flights = [];
  // A slot with no picture: the other one simply flies into it.
  if (a) { const c = copy(a, ra); copies.push(c); flights.push(c.animate([{ transform: "none" }, { transform: to(ra, rb) }], opts).finished); }
  if (b) { const c = copy(b, rb); copies.push(c); flights.push(c.animate([{ transform: "none" }, { transform: to(rb, ra) }], opts).finished); }
  await Promise.all(flights).catch(() => {});
  return () => { for (const c of copies) c.remove(); for (const el of pics) el.style.visibility = ""; };
}
