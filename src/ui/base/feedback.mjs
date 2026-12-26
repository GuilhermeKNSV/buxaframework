/**
 * Small feedback motions shared by Buxa's windows (skills: emil-design-eng, transitions-dev). Web Animations API: they
 * run on the compositor, can be started again at any moment, and leave nothing behind. Reduced motion keeps only colour.
 */
const calm = (el) => el?.ownerDocument?.defaultView?.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
export const EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";

/** "No": a short shake of the thing that refused. */
export function refuse(el) {
  if (!el?.animate || calm(el)) return null;
  for (const a of el.getAnimations?.() ?? []) if (a.id === "bxf-refuse") a.cancel();
  return el.animate([0, 6, -6, 4, 0].map((x) => ({ transform: `translateX(${x}px)` })), { id: "bxf-refuse", duration: 280, easing: EASE_OUT });
}

/** "Done": the row or card lights up once in the accent colour and fades back. */
export function confirmGlow(el, color = "var(--bxf-accent)") {
  if (!el?.animate) return null;
  return el.animate([{ backgroundColor: `color-mix(in srgb, ${color} 26%, transparent)` }, { backgroundColor: "transparent" }], { id: "bxf-glow", duration: 600, easing: "ease-out" });
}

/**
 * A number that changed: the digits that differ cross over, up when it grew, down when it shrank. The text is right at
 * once for screen readers and for a second change half way.
 */
export function rollNumber(el, next, { up = null } = {}) {
  const prev = el.dataset.rolled ?? el.textContent;
  const text = String(next);
  if (prev === text) return;
  el.dataset.rolled = text;
  el.setAttribute("aria-label", text);
  const doc = el.ownerDocument;
  if (calm(el) || !el.animate) { el.textContent = text; return; }
  const num = (s) => Number(String(s).replace(/[^\d.-]/g, "")) || 0;
  const dir = (up ?? num(text) >= num(prev)) ? 1 : -1;
  const same = prev.length === text.length;
  el.replaceChildren(...[...text].map((ch, i) => {
    if (same && prev[i] === ch) return doc.createTextNode(ch);
    const slot = doc.createElement("span");
    slot.style.cssText = "display:inline-block";
    slot.textContent = ch;
    slot.animate([{ transform: `translateY(${0.35 * dir}em)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 260, easing: EASE_OUT });
    return slot;
  }));
}
