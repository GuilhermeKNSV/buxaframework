import { pictureWindowSize, zoomStep, zoomAt } from "../../core/items/roleplay.mjs";

/**
 * The picture view (board 73 A): the window is the picture; with "Zoom and pan" (board 73 C) the wheel zooms around the
 * cursor, dragging moves, and the window bar has − / % / + / fit. Shared by the item sheet and the "shown to the table"
 * window. DOM only; the maths is in core/items/roleplay.
 */
export const ZOOM_BAR = "bxf-rp-zoombar";

/** Sizes the window to the picture once it has loaded (the picture's own size, small or large; kept on screen). */
export function fitWindowToPicture(app, size) {
  const img = app.element?.querySelector(".bxf-rp__img");
  if (!img) return;
  const apply = () => {
    const header = app.element.querySelector(".window-header")?.offsetHeight ?? 36;
    const { width, height } = pictureWindowSize(size, { w: img.naturalWidth, h: img.naturalHeight }, { w: globalThis.innerWidth, h: globalThis.innerHeight }, header);
    app.setPosition({ width, height });
  };
  if (img.complete && img.naturalWidth) apply();
  else img.addEventListener("load", apply, { once: true });
}

/** Wheel zoom and drag to move on the stage; state lives on the app (app.bxfZoom) so a re-render keeps the view. */
export function wireZoom(app, scope) {
  const stage = () => app.element?.querySelector(".bxf-rp__stage.is-zoom");
  const paint = () => {
    const el = stage();
    const img = el?.querySelector(".bxf-rp__img");
    const v = app.bxfZoom;
    if (!img || !v) return;
    img.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.zoom})`;
    const pct = app.element.querySelector(`.${ZOOM_BAR} [data-rp-pct]`);
    if (pct) pct.textContent = `${Math.round(v.zoom * 100)}%`;
  };
  app.bxfZoom ??= { zoom: 1, x: 0, y: 0 };
  scope.listen(app.element, "wheel", (event) => {
    const el = stage();
    if (!el || !el.contains(event.target)) return;
    event.preventDefault();
    const r = el.getBoundingClientRect();
    const v = app.bxfZoom;
    app.bxfZoom = zoomAt(v, zoomStep(v.zoom, event.deltaY < 0 ? 1 : -1), { x: event.clientX - r.left, y: event.clientY - r.top });
    paint();
  }, { passive: false });
  let drag = null;
  scope.listen(app.element, "pointerdown", (event) => {
    const el = stage();
    if (!el || !el.contains(event.target) || event.button !== 0 || event.target.closest("button")) return;
    drag = { x: event.clientX, y: event.clientY, from: { ...app.bxfZoom } };
    el.setPointerCapture?.(event.pointerId);
    el.classList.add("is-dragging");
  });
  scope.listen(app.element, "pointermove", (event) => {
    if (!drag) return;
    app.bxfZoom = { ...drag.from, x: drag.from.x + event.clientX - drag.x, y: drag.from.y + event.clientY - drag.y };
    paint();
  });
  const end = () => { if (drag) { drag = null; stage()?.classList.remove("is-dragging"); } };
  scope.listen(app.element, "pointerup", end);
  scope.listen(app.element, "pointercancel", end);
  return {
    paint,
    step(dir) {
      const el = stage();
      if (!el) return;
      const r = el.getBoundingClientRect();
      app.bxfZoom = zoomAt(app.bxfZoom, zoomStep(app.bxfZoom.zoom, dir), { x: r.width / 2, y: r.height / 2 });
      paint();
    },
    reset() { app.bxfZoom = { zoom: 1, x: 0, y: 0 }; paint(); }
  };
}

/** Puts − / % / + / fit in the window bar (zoom on) or takes them out (zoom off). Buttons use the app's actions. */
export function syncZoomBar(app, on, L) {
  const header = app.element?.querySelector(".window-header");
  header?.querySelector(`.${ZOOM_BAR}`)?.remove();
  if (!on || !header) return;
  const bar = document.createElement("div");
  bar.className = ZOOM_BAR;
  const btn = (action, icon, label) => `<button type="button" class="bxf-rp-zoombar__btn" data-action="${action}" aria-label="${label}"><i class="fa-solid ${icon}" inert></i></button>`;
  bar.innerHTML = `${btn("bxfZoomOut", "fa-minus", L("BUXA.Rp.ZoomOut"))}<span class="bxf-rp-zoombar__pct" data-rp-pct>${Math.round((app.bxfZoom?.zoom ?? 1) * 100)}%</span>${btn("bxfZoomIn", "fa-plus", L("BUXA.Rp.ZoomIn"))}${btn("bxfZoomFit", "fa-expand", L("BUXA.Rp.ZoomFit"))}`;
  const anchor = header.querySelector("[data-action=toggleControls]") ?? header.querySelector("[data-action=close]");
  anchor ? anchor.before(bar) : header.append(bar);
}
