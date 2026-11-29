import { panThumb, THUMB_DEFAULT } from "../../core/items/thumb.mjs";

/**
 * The "Small picture" editor in Configure → Visuals (board 90 A): drag the picture to move it, wheel or the slider to
 * zoom; the three small boxes follow while you do it. Saved into the draft (`thumb`) when you let go.
 * o: { scope, get() → draft, set(nextDraft) }
 */
export function wireThumbEditor(root, { scope, get, set }) {
  const edOf = (el) => el?.closest?.("[data-thumb-ed]");
  const read = (ed) => ({ zoom: Number(ed.dataset.zoom) || THUMB_DEFAULT.zoom, x: Number(ed.dataset.x ?? 50), y: Number(ed.dataset.y ?? 50) });
  /** Show a framing on every box of the editor, without saving. */
  const show = (ed, t) => {
    ed.dataset.zoom = t.zoom; ed.dataset.x = t.x; ed.dataset.y = t.y;
    for (const b of ed.querySelectorAll(".bxf-thumb")) {
      b.style.setProperty("--tz", String(t.zoom / 100));
      b.style.setProperty("--tx", `${t.x}%`);
      b.style.setProperty("--ty", `${t.y}%`);
    }
    const val = ed.querySelector("[data-thumb-val]");
    if (val) val.textContent = `${t.zoom}%`;
    const range = ed.querySelector("[data-thumb-zoom]");
    if (range && Number(range.value) !== t.zoom) range.value = String(t.zoom);
  };
  const save = (t) => set({ ...get(), thumb: { zoom: Math.round(t.zoom), x: t.x, y: t.y } });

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
    show(drag.ed, panThumb(drag.start, (e.clientX - drag.x) / drag.w, (e.clientY - drag.y) / drag.w));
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
    if (!e.target.matches?.("[data-thumb-zoom]")) return;
    const ed = edOf(e.target);
    show(ed, { ...read(ed), zoom: Number(e.target.value) });
  });
  scope.listen(root, "change", (e) => {
    if (!e.target.matches?.("[data-thumb-zoom]")) return;
    save(read(edOf(e.target)));
  });
  let wheelTimer = null;
  scope.listen(root, "wheel", (e) => {
    const box = e.target.closest?.("[data-thumb-drag]");
    if (!box) return;
    e.preventDefault();
    const ed = edOf(box);
    const t = read(ed);
    show(ed, { ...t, zoom: Math.min(400, Math.max(100, t.zoom + (e.deltaY < 0 ? 10 : -10))) });
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => save(read(ed)), 300);
  }, { passive: false });
  scope.listen(root, "click", (e) => {
    if (!e.target.closest?.("[data-thumb-reset]")) return;
    const { thumb: _drop, ...rest } = get();
    set(rest);
  });
}
