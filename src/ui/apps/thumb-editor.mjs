import { panThumb, THUMB_DEFAULT } from "../../core/items/thumb.mjs";

/**
 * The "Small picture" editor in Configure → Visuals (board 90 A): drag the picture to move it, wheel or the slider to
 * zoom, Shift + wheel or the slider to turn; the three small boxes follow while you do it. Saved into the draft (`thumb`) when you let go.
 * o: { scope, get() → draft, set(nextDraft) }
 */
export function wireThumbEditor(root, { scope, get, set }) {
  const edOf = (el) => el?.closest?.("[data-thumb-ed]");
  const read = (ed) => ({ zoom: Number(ed.dataset.zoom) || THUMB_DEFAULT.zoom, x: Number(ed.dataset.x ?? 50), y: Number(ed.dataset.y ?? 50),
    rot: Number(ed.dataset.rot ?? 0) || 0, fit: ed.dataset.fit === "whole" ? "whole" : "fill" });
  /** Show a framing on every box of the editor, without saving. */
  const show = (ed, t) => {
    ed.dataset.zoom = t.zoom; ed.dataset.x = t.x; ed.dataset.y = t.y; ed.dataset.rot = t.rot; ed.dataset.fit = t.fit;
    for (const b of ed.querySelectorAll(".bxf-thumb")) {
      b.style.setProperty("--tz", String(t.zoom / 100));
      b.style.setProperty("--tx", `${t.x}%`);
      b.style.setProperty("--ty", `${t.y}%`);
      b.style.setProperty("--tr", `${t.rot}deg`);
      b.style.setProperty("--tf", t.fit === "whole" ? "contain" : "cover");
    }
    const val = ed.querySelector("[data-thumb-val]");
    if (val) val.textContent = `${t.zoom}%`;
    const range = ed.querySelector("[data-thumb-zoom]");
    if (range && Number(range.value) !== t.zoom) range.value = String(t.zoom);
    const rv = ed.querySelector("[data-thumb-rotval]");
    if (rv) rv.textContent = `${t.rot}°`;
  };
  const save = (t) => set({ ...get(), thumb: { zoom: Math.round(t.zoom), x: t.x, y: t.y, rot: Math.round(t.rot), fit: t.fit } });

  let drag = null;
  scope.listen(root, "pointerdown", (e) => {
    const box = e.target.closest?.("[data-thumb-drag]");
    if (!box || e.button !== 0) return;
    e.preventDefault();
    const ed = edOf(box);
    drag = { ed, box, start: read(ed), x: e.clientX, y: e.clientY, w: box.getBoundingClientRect().width || 1 };
    box.setPointerCapture?.(e.pointerId);
    box.classList.add("is-dragging");
  });
  scope.listen(root, "pointermove", (e) => {
    if (!drag) return;
    // A turned picture moves with the pointer: the drag is turned back into the picture's own directions.
    const dx = (e.clientX - drag.x) / drag.w;
    const dy = (e.clientY - drag.y) / drag.w;
    const r = (-drag.start.rot * Math.PI) / 180;
    show(drag.ed, panThumb(drag.start, dx * Math.cos(r) - dy * Math.sin(r), dx * Math.sin(r) + dy * Math.cos(r)));
  });
  const end = () => {
    if (!drag) return;
    const { ed, box } = drag;
    drag = null;
    box.classList.remove("is-dragging");
    save(read(ed));
  };
  scope.listen(root, "pointerup", end);
  scope.listen(root, "pointercancel", end);

  // Zoom: the slider follows live, saves when let go; the wheel over the picture zooms in steps.
  scope.listen(root, "input", (e) => {
    const ed = edOf(e.target);
    if (e.target.matches?.("[data-thumb-zoom]")) show(ed, { ...read(ed), zoom: Number(e.target.value) });
    else if (e.target.matches?.("[data-thumb-rot]")) show(ed, { ...read(ed), rot: Number(e.target.value) });
  });
  scope.listen(root, "change", (e) => {
    const ed = edOf(e.target);
    if (e.target.matches?.("[data-thumb-fit]")) { const t = { ...read(ed), fit: e.target.checked ? "whole" : "fill" }; show(ed, t); save(t); return; }
    if (e.target.matches?.("[data-thumb-zoom], [data-thumb-rot]")) save(read(ed));
  });
  let wheelTimer = null;
  scope.listen(root, "wheel", (e) => {
    const box = e.target.closest?.("[data-thumb-drag]");
    if (!box) return;
    e.preventDefault();
    const ed = edOf(box);
    const t = read(ed);
    const up = (e.deltaY || e.deltaX) < 0;
    // Like the shape editor: wheel zooms, Shift + wheel turns (15° steps).
    if (e.shiftKey) { const r = t.rot + (up ? 15 : -15); show(ed, { ...t, rot: r > 180 ? r - 360 : r < -180 ? r + 360 : r }); }
    else show(ed, { ...t, zoom: Math.min(400, Math.max(25, t.zoom + (up ? 10 : -10))) });
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => save(read(ed)), 300);
  }, { passive: false });
  scope.listen(root, "click", (e) => {
    if (!e.target.closest?.("[data-thumb-reset]")) return;
    const { thumb: _drop, ...rest } = get();
    set(rest);
  });
}
