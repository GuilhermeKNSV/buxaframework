/**
 * Looking around a big picture (journal maps and boards): the wheel zooms at the pointer, dragging moves it, a
 * double-click on nothing shows it whole again. It always fits its box at first and never leaves it.
 * keep: { z, x, y } stays with the journal, so a redraw does not jump. apply({ s, x, y }) puts it on screen.
 * → { at(event) → the point in the picture's own units, pan(dx, dy), scale() }
 */
export const ZOOM_MAX = 8;

/** Where it may be: centred while smaller than its box, else no gap at the edges. */
export const settle = (offset, box, size) => (size <= box ? (box - size) / 2 : Math.min(0, Math.max(box - size, offset)));

export function panZoom({ env, view, size, keep, signal, apply }) {
  keep.z ??= 1;
  const fit = () => Math.min(view.clientWidth / size.w, view.clientHeight / size.h) || 1;
  const scale = () => fit() * keep.z;
  function draw() {
    const s = scale();
    keep.x = settle(keep.x ?? 0, view.clientWidth, size.w * s);
    keep.y = settle(keep.y ?? 0, view.clientHeight, size.h * s);
    apply({ s, x: keep.x, y: keep.y });
  }
  const at = (e) => {
    const r = view.getBoundingClientRect();
    const s = scale();
    return { x: (e.clientX - r.left - keep.x) / s, y: (e.clientY - r.top - keep.y) / s };
  };
  view.addEventListener("wheel", (e) => {
    e.preventDefault();
    const p = at(e);
    const was = scale();
    keep.z = Math.min(ZOOM_MAX, Math.max(1, keep.z * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015))));
    keep.x += p.x * (was - scale());
    keep.y += p.y * (was - scale());
    draw();
  }, { signal, passive: false });
  view.addEventListener("dblclick", (e) => { if (!e.target.closest("button, [data-t]")) { keep.z = 1; draw(); } }, { signal });
  const watch = new env.ResizeObserver(draw);
  watch.observe(view);
  signal.addEventListener("abort", () => watch.disconnect(), { once: true });
  draw();
  return { at, scale, pan(dx, dy) { keep.x += dx; keep.y += dy; draw(); } };
}
