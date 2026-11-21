/**
 * A layer of HTML over the scene that follows the canvas (board 67 / 68): stack badges under tokens now, GM Shortcut
 * pins later. It sits next to Foundry's HUD and is aligned the same way (HeadsUpDisplayContainer#align:
 * canvas.primary global position + stage scale), so children use scene coordinates.
 * createTokenLayer(env) → { root (element), place(el, token, where), clear(), destroy() }
 */
export function createTokenLayer(env) {
  const root = document.createElement("div");
  root.className = "bxf bxf-token-layer";
  root.setAttribute("aria-hidden", "true");
  const host = () => env.canvas?.hud?.element ?? document.getElementById("hud");

  function mount() {
    const h = host();
    // Before the HUD element: Foundry's token HUD (right-click a token) stays on top of the badges.
    if (h?.parentElement && root.parentElement !== h.parentElement) h.before(root);
    else if (!root.parentElement) document.body.append(root);
  }

  function align() {
    const c = env.canvas;
    if (!c?.ready || !c.primary || !c.dimensions) { root.hidden = true; return; }
    root.hidden = false;
    mount();
    const { x, y } = c.primary.getGlobalPosition();
    Object.assign(root.style, { left: `${x}px`, top: `${y}px`, width: `${c.dimensions.width}px`, height: `${c.dimensions.height}px`, transform: `scale(${c.stage.scale.x})` });
  }

  /** Puts el at a token, in scene coordinates. where: "below" (under the token) | "above" | "center". */
  function place(el, token, where = "below") {
    const t = token?.document ? token : null;
    if (!t) return;
    const x = t.x ?? t.document.x;
    const y = t.y ?? t.document.y;
    const w = t.w ?? t.document.width * (env.canvas.grid?.size ?? 100);
    const h = t.h ?? t.document.height * (env.canvas.grid?.size ?? 100);
    el.style.left = `${x + w / 2}px`;
    el.style.top = `${where === "below" ? y + h : where === "above" ? y : y + h / 2}px`;
    if (el.parentElement !== root) root.append(el);
  }

  const hooks = [
    ["canvasReady", align], ["canvasPan", align],
    ["canvasTearDown", () => { root.replaceChildren(); root.hidden = true; }]
  ].map(([name, fn]) => [name, env.Hooks.on(name, fn)]);
  window.addEventListener("resize", align);
  align();

  return {
    root, place, align,
    clear: () => root.replaceChildren(),
    destroy() { for (const [name, id] of hooks) env.Hooks.off(name, id); window.removeEventListener("resize", align); root.remove(); }
  };
}
