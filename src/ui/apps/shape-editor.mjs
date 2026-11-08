import { isConnected } from "../../core/inventory/geometry.mjs";
import { addCell, removeCell, ART_DEFAULT, artStyle } from "./shape-context.mjs";

/**
 * Shape painter and artwork handles in the item configuration (inventory R22-R23, R44; design m4/ShapeConfig).
 * Click a dashed cell to add it; right-click a cell to remove it (refused if it would split the shape).
 * Drag the art to move it, a corner to resize, the dot to turn (Shift snaps 15°); arrow keys nudge (Shift ×5).
 * While dragging only the art's style changes; the draft is committed once on release.
 *
 * o: { scope, get() → draft, set(nextDraft) }
 */
export function wireShapeEditor(root, { scope, get, set }) {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v)));
  const artOf = () => ({ ...ART_DEFAULT, ...(get().art ?? {}) });
  const commitArt = (art) => set({ ...get(), art: { scale: clamp(art.scale, 20, 300), rot: clamp(art.rot, -180, 180), x: clamp(art.x, -200, 200), y: clamp(art.y, -200, 200) } });
  let drag = null;

  scope.listen(root, "click", (e) => {
    const add = e.target.closest?.("[data-shape-add]");
    if (add) {
      set({ ...get(), shape: addCell(get().shape, [Number(add.dataset.x), Number(add.dataset.y)]) });
      return;
    }
    const btn = e.target.closest?.("[data-shape-action]");
    if (!btn) return;
    if (btn.dataset.shapeAction === "reset") set({ ...get(), shape: null, art: null });
    if (btn.dataset.shapeAction === "fit") set({ ...get(), art: null });
  });

  scope.listen(root, "contextmenu", (e) => {
    const cell = e.target.closest?.("[data-shape-cell]");
    if (!cell) return;
    e.preventDefault();
    const res = removeCell(get().shape, [Number(cell.dataset.x), Number(cell.dataset.y)], isConnected);
    if (res.refused) {
      cell.classList.remove("is-refused");
      void cell.offsetWidth;
      cell.classList.add("is-refused");
      return;
    }
    set({ ...get(), shape: res.shape });
  });

  scope.listen(root, "pointerdown", (e) => {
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

  // Sliders and number fields: the art follows while typing/sliding; the form redraws once on change.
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
