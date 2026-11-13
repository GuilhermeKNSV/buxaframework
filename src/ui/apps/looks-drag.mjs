/**
 * Configure → Visuals → On the map (owner board 35): resize and turn the item right in the preview, next to a
 * token for scale. Drag the corner to resize (20–400 %), the dot to turn (−180–180°, Shift snaps 5 % / 15°); the
 * sliders move with it. Nothing is saved until Save changes, like every other field.
 * o: { scope, get() → draft, set(draft) }
 */
export function wireLooksDrag(root, { scope, get, set }) {
  let drag = null;
  const art = () => root.querySelector("[data-looks-art]");
  const preview = (scale, rot) => {
    const a = art();
    if (!a) return;
    a.style.width = `${48 * scale / 100}px`;
    a.style.height = `${48 * scale / 100}px`;
    a.style.transform = `translate(-50%, -50%) rotate(${rot}deg)`;
    root.querySelectorAll("[data-looks-val=scale]").forEach((x) => { x.textContent = `${Math.round(scale)}%`; });
    root.querySelectorAll("[data-looks-val=rot]").forEach((x) => { x.textContent = `${Math.round(rot)}°`; });
    const s = root.querySelector("input[data-path='scene.scale']");
    const r = root.querySelector("input[data-path='scene.rot']");
    if (s && drag) s.value = String(Math.round(scale));
    if (r && drag) r.value = String(Math.round(rot));
  };
  scope.listen(root, "pointerdown", (e) => {
    const h = e.target.closest?.("[data-looks-h]");
    if (!h || e.button !== 0) return;
    e.preventDefault();
    const a = art().getBoundingClientRect();
    const scene = get().scene ?? {};
    drag = { h: h.dataset.looksH, cx: a.left + a.width / 2, cy: a.top + a.height / 2, scale: scene.scale ?? 100, rot: scene.rot ?? 0 };
    h.setPointerCapture?.(e.pointerId);
  });
  scope.listen(root, "pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.cx;
    const dy = e.clientY - drag.cy;
    if (drag.h === "rot") {
      let a = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
      if (a > 180) a -= 360;
      drag.rot = e.shiftKey ? Math.round(a / 15) * 15 : Math.round(a);
    } else {
      const pct = Math.max(20, Math.min(400, ((Math.hypot(dx, dy) / Math.SQRT2) / 24) * 100));
      drag.scale = e.shiftKey ? Math.round(pct / 5) * 5 : Math.round(pct);
    }
    preview(drag.scale, drag.rot);
  });
  scope.listen(root, "pointerup", () => {
    if (!drag) return;
    const d = get();
    const next = { ...d, scene: { ...(d.scene ?? {}), scale: drag.scale, rot: drag.rot } };
    drag = null;
    set(next);
  });
  // Sliders: live preview while dragging the thumb; the change event saves it to the draft (data-path).
  scope.listen(root, "input", (e) => {
    const el = e.target.closest?.("input[type=range][data-path^='scene.']");
    if (!el) return;
    const s = Number(root.querySelector("input[data-path='scene.scale']")?.value ?? 100);
    const r = Number(root.querySelector("input[data-path='scene.rot']")?.value ?? 0);
    preview(s, r);
  });
}
