import { onEscape } from "./escape-stack.mjs";

/**
 * Small anchored popover inside a window (add points, roll menu, breakdown).
 * One open per window; closes on outside pointerdown, Escape, scroll or a new popover.
 * Stays inside the window and the viewport (sheets R44, items R97).
 *
 * @param {HTMLElement} root  the window element
 * @param {HTMLElement} anchor element to sit next to
 * @param {string} html  already rendered content
 * @param {{ scope, className?: string, onClick?: (button: HTMLElement, close: () => void) => void,
 *           onSubmit?: (form: HTMLFormElement, close: () => void) => void }} options
 * @returns {() => void} close
 */
export function openPopover(root, anchor, html, { scope, className = "", onClick, onSubmit }) {
  // Clicking the same control again closes its popover (toggle).
  const open = root.querySelector(".bxf-pop");
  if (open) {
    const same = open.bxfAnchor === anchor;
    open.bxfClose?.();
    if (same) return () => {};
  }
  const host = root.querySelector(".window-content") ?? root;
  const pop = document.createElement("div");
  pop.className = `bxf-pop ${className}`.trim();
  pop.setAttribute("role", "dialog");
  pop.innerHTML = html;
  host.append(pop);

  const a = anchor.getBoundingClientRect();
  const r = host.getBoundingClientRect();
  const p = pop.getBoundingClientRect();
  const margin = 8;
  let left = a.left - r.left;
  let top = a.bottom - r.top + 4;
  left = Math.min(left, r.width - p.width - margin);
  if (top + p.height > r.height - margin) top = Math.max(margin, a.top - r.top - p.height - 4);
  pop.style.left = `${Math.max(margin, left) + host.scrollLeft}px`;
  pop.style.top = `${top + host.scrollTop}px`;

  const disposers = [];
  const close = () => {
    disposers.forEach((d) => d());
    pop.remove();
    anchor.focus?.({ preventScroll: true });
  };
  pop.bxfClose = close;
  pop.bxfAnchor = anchor;
  const on = (target, type, fn, opts) => {
    target.addEventListener(type, fn, opts);
    const off = () => target.removeEventListener(type, fn, opts);
    disposers.push(off);
    scope?.add?.(off);
  };
  on(document, "pointerdown", (e) => { if (!pop.contains(e.target) && !anchor.contains(e.target)) close(); }, true);
  on(document, "keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } }, true);
  // One Escape closes this box, not the window it is in (a redraw may have taken it away already).
  const offEscape = onEscape(() => { if (!pop.isConnected) { offEscape(); return false; } close(); return true; });
  disposers.push(offEscape);
  scope?.add?.(offEscape);
  on(host, "scroll", close);
  if (onClick) on(pop, "click", (e) => { const b = e.target.closest("button[data-pop]"); if (b && !b.disabled) onClick(b, close); });
  if (onSubmit) on(pop, "submit", (e) => { e.preventDefault(); onSubmit(e.target, close); });
  pop.querySelector("input, button:not([disabled])")?.focus({ preventScroll: true });
  return close;
}
