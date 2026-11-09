import { isConnected } from "../../core/inventory/geometry.mjs";
import { addCell, removeCell, ART_DEFAULT, artStyle } from "./shape-context.mjs";

/**
 * Shape painter and artwork handles in the item configuration (inventory R22-R23, R44; design m4/ShapeConfig;
 * owner feedback 2026-11-08: the picture's handles only after a right-click).
 * - Click a dashed cell to add it; click a cell of the shape to remove it (refused, with a shake, if that
 *   would split the shape). The picture never gets in the way of painting.
 * - Right-click the picture: it becomes editable (outline, corner handles, turn dot). Drag it to move, pull a
 *   corner to resize, drag the dot to turn (Shift snaps 15°); arrow keys nudge (Shift ×5).
 * - Click anywhere outside the picture, or press Escape, to finish.
 * The editing state lives on the window element (`data-art-edit`), so it survives the form redrawing.
 * While dragging only the picture's style changes; the draft is committed once on release.
 *
 * o: { scope, get() → draft, set(nextDraft) }
 */
export function wireShapeEditor(root, { scope, get, set }) {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v)));
  const artOf = () => ({ ...ART_DEFAULT, ...(get().art ?? {}) });
  const commitArt = (art) => set({ ...get(), art: { scale: clamp(art.scale, 20, 300), rot: clamp(art.rot, -180, 180), x: clamp(art.x, -200, 200), y: clamp(art.y, -200, 200) } });
  const editing = () => root.hasAttribute("data-art-edit");
  const setEditing = (on) => {
    root.toggleAttribute("data-art-edit", on);
    if (on) root.querySelector("[data-art-box]")?.focus({ preventScroll: true });
  };
  let drag = null;

  /** Is a client point on the picture as drawn (its turned and scaled box)? */
  function onPicture(x, y) {
    const img = root.querySelector("[data-art-img]");
    const r = img?.getBoundingClientRect();
    return Boolean(r && r.width && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
  }

  scope.listen(root, "click", (e) => {
    if (editing()) {
      // While editing, a click outside the picture only finishes editing.
      if (!e.target.closest?.("[data-art-box]")) {
        setEditing(false);
        if (e.target.closest?.(".bxf-shape__paint")) return;
      } else return;
    }
    const add = e.target.closest?.("[data-shape-add]");
    if (add) {
      set({ ...get(), shape: addCell(get().shape, [Number(add.dataset.x), Number(add.dataset.y)]) });
      return;
    }
    const cell = e.target.closest?.("[data-shape-cell]");
    if (cell) {
      const res = removeCell(get().shape, [Number(cell.dataset.x), Number(cell.dataset.y)], isConnected);
      if (res.refused) {
        cell.classList.remove("is-refused");
        void cell.offsetWidth;
        cell.classList.add("is-refused");
        return;
      }
      set({ ...get(), shape: res.shape });
      return;
    }
    const btn = e.target.closest?.("[data-shape-action]");
    if (!btn) return;
    if (btn.dataset.shapeAction === "reset") set({ ...get(), shape: null, art: null });
    if (btn.dataset.shapeAction === "fit") set({ ...get(), art: null });
  });

  scope.listen(root, "contextmenu", (e) => {
    if (!e.target.closest?.(".bxf-shape__paint")) return;
    e.preventDefault();
    if (onPicture(e.clientX, e.clientY) || e.target.closest?.("[data-art-box]")) setEditing(true);
  });

  scope.listen(root, "pointerdown", (e) => {
    if (!editing()) return;
    const handle = e.target.closest?.("[data-art-handle]");
    if (!handle || e.button !== 0) return;
    const box = root.querySelector("[data-art-box]");
    const img = root.querySelector("[data-art-img]");
    if (!box || !img) return;
    e.preventDefault();
    const r = box.getBoundingClientRect();
    const center = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    drag = { kind: handle.dataset.artHandle, img, start: { x: e.clientX, y: e.clientY }, art: artOf(), center, w: r.width || 1, h: r.height || 1,
      startDist: Math.hypot(e.clientX - center.x, e.clientY - center.y) || 1 };
    handle.setPointerCapture?.(e.pointerId);
  });

  scope.listen(root, "pointermove", (e) => {
    if (!drag) return;
    const a = { ...drag.art };
    if (drag.kind === "move") {
      a.x = drag.art.x + ((e.clientX - drag.start.x) / drag.w) * 100;
      a.y = drag.art.y + ((e.clientY - drag.start.y) / drag.h) * 100;
    } else if (drag.kind === "scale") {
      a.scale = drag.art.scale * (Math.hypot(e.clientX - drag.center.x, e.clientY - drag.center.y) / drag.startDist);
    } else if (drag.kind === "rot") {
      let deg = (Math.atan2(e.clientY - drag.center.y, e.clientX - drag.center.x) * 180) / Math.PI + 90;
      if (deg > 180) deg -= 360;
      if (e.shiftKey) deg = Math.round(deg / 15) * 15;
      a.rot = deg;
    }
    drag.now = { scale: clamp(a.scale, 20, 300), rot: clamp(a.rot, -180, 180), x: clamp(a.x, -200, 200), y: clamp(a.y, -200, 200) };
    drag.img.style.transform = artStyle(drag.now);
  });

  scope.listen(root, "pointerup", () => {
    if (!drag) return;
    const now = drag.now;
    drag = null;
    if (now) commitArt(now);
  });

  // Sliders and number fields: the picture follows while typing/sliding; the form redraws once on change.
  const artFields = () => {
    const a = artOf();
    for (const el of root.querySelectorAll("[data-path^='art.']")) {
      const v = Number(el.value);
      if (el.value !== "" && Number.isFinite(v)) a[el.dataset.path.slice(4)] = v;
    }
    return a;
  };
  scope.listen(root, "input", (e) => {
    const el = e.target.closest?.("[data-path^='art.']");
    if (!el) return;
    const a = artFields();
    for (const twin of root.querySelectorAll(`[data-path='${el.dataset.path}']`)) if (twin !== el) twin.value = el.value;
    const img = root.querySelector("[data-art-img]");
    if (img) img.style.transform = artStyle(a);
  });
  scope.listen(root, "change", (e) => {
    if (e.target.closest?.("[data-path^='art.']")) set({ ...get() });
  });

  scope.listen(root, "keydown", (e) => {
    if (!editing()) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setEditing(false); return; }
    if (!e.target.closest?.("[data-art-box]")) return;
    const step = e.shiftKey ? 5 : 1;
    const a = artOf();
    if (e.key === "ArrowLeft") a.x -= step;
    else if (e.key === "ArrowRight") a.x += step;
    else if (e.key === "ArrowUp") a.y -= step;
    else if (e.key === "ArrowDown") a.y += step;
    else return;
    e.preventDefault();
    commitArt(a);
  });
}
