/**
 * Item tooltip behaviour (items R96-R97; design m2d/Tooltip).
 * Timing: opens after 1 s of hover (at once on keyboard focus); a short grace lets the pointer move into it;
 * hides on pointerdown, right-click, scroll and while dragging; never for an item whose sheet is open.
 * Placement: right of the target, flipped left when the right has less room, top-aligned, never taller than the
 * viewport (scrolls inside), focusable.
 *
 * o: { scope, selector, build(el) → Promise<string|null> (HTML), isSheetOpen(el) → boolean, delay?, grace? }
 */
export function wireItemTooltip(root, { scope, selector, build, isSheetOpen = () => false, delay = 1000, grace = 160 }) {
  const doc = root.ownerDocument ?? document;
  const win = doc.defaultView ?? globalThis;
  let tip = null;
  let target = null;
  let openTimer = 0;
  let hideTimer = 0;
  let token = 0;

  const clear = () => { win.clearTimeout(openTimer); win.clearTimeout(hideTimer); };
  function hide() {
    clear();
    token += 1;
    tip?.remove();
    tip = null;
    target = null;
  }

  function place(el) {
    const r = el.getBoundingClientRect();
    const vw = win.innerWidth;
    const vh = win.innerHeight;
    const gap = 8;
    tip.style.maxHeight = `${vh - 16}px`;
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const right = vw - r.right - gap;
    const left = r.left - gap;
    const x = right >= w || right >= left ? Math.min(r.right + gap, vw - w - 8) : Math.max(8, r.left - gap - w);
    const y = Math.max(8, Math.min(r.top, vh - h - 8));
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
  }

  async function show(el) {
    if (root.classList.contains("bxf-dragging") || isSheetOpen(el)) return;
    const mine = ++token;
    const html = await build(el);
    if (mine !== token || !html || !el.isConnected) return;
    tip?.remove();
    tip = doc.createElement("div");
    tip.className = "bxf bxf-itip";
    tip.setAttribute("role", "tooltip");
    tip.tabIndex = -1;
    tip.innerHTML = html;
    doc.body.append(tip);
    target = el;
    place(el);
    tip.addEventListener("pointerenter", () => win.clearTimeout(hideTimer));
    tip.addEventListener("pointerleave", () => { hideTimer = win.setTimeout(hide, grace); });
  }

  scope.listen(root, "pointerover", (e) => {
    const el = e.target.closest?.(selector);
    if (!el || !root.contains(el) || el === target) return;
    clear();
    if (tip) hide();
    openTimer = win.setTimeout(() => show(el), delay);
  });
  scope.listen(root, "pointerout", (e) => {
    const el = e.target.closest?.(selector);
    if (!el || el.contains(e.relatedTarget)) return;
    win.clearTimeout(openTimer);
    // Left while the content was still being built: that tip must not appear afterwards (it would stay stuck).
    if (!tip) token += 1;
    if (tip) hideTimer = win.setTimeout(hide, grace);
  });
  scope.listen(root, "focusin", (e) => {
    const el = e.target.closest?.(selector);
    if (el && root.contains(el) && el.matches(":focus-visible")) { clear(); show(el); }
  });
  scope.listen(root, "focusout", (e) => { if (e.target.closest?.(selector)) hide(); });
  for (const type of ["pointerdown", "contextmenu"]) scope.listen(doc, type, (e) => { if (!tip?.contains(e.target)) hide(); }, true);
  scope.listen(doc, "scroll", (e) => { if (!tip?.contains(e.target)) hide(); }, true);
  scope.listen(doc, "keydown", (e) => { if (e.key === "Escape" && tip) hide(); }, true);
  scope.add?.(hide);
  return { hide };
}
