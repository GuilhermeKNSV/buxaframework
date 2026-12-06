import { buttonShows, buttonRefusal, buttonText, onButton } from "../../core/scene/buttons.mjs";
import { AREA_COLORS } from "../../core/scene/areas.mjs";

/**
 * Map buttons on the map (board 105; owner 2026-12-02: a button is an object on the map, not a zone). Every client
 * draws the viewed scene's buttons (scene flag `buttons`, core/scene/buttons) and acts on a click.
 * - Locked: drawn as its look (marker, label, outline, or nothing until the mouse is over it) and clicked through the
 *   map (#board) with the Tokens tool; the GM's other tools (walls, lights, drawing…) are never touched.
 * - Unlocked (GM): a dashed box over the map to drag, a corner to resize and a lock button.
 * - The GM right-clicks a locked button (Tokens tool) for Settings, Unlock, Remove.
 * Verified V14: Canvas#canvasCoordinatesFromClient / #clientCoordinatesFromCanvas (client/canvas/board.mjs:1969, 1981).
 * deps: { env, registry, list() → the scene's buttons, act: { notify, storage(b), journal(id), picture(src, title) },
 *   gm: { move(id, { x, y, w, h }), lock(id, locked), menu(b, event) } }
 */
export function createMapButtons({ env, registry, list, act, gm }) {
  const doc = env.document;
  const L = (k) => env.game.i18n.localize(k);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const isGM = () => env.game.user.isGM;
  let root = null;
  let hover = null;
  let press = null;
  let drag = null;

  const pickup = () => Number(registry.get("lootRules")?.lootDistance) || 5;
  const tokensTool = () => (env.ui?.controls?.control?.name ?? "tokens") === "tokens";

  /** Feet from the closest of my tokens on this scene to the button (0 on it). */
  function nearest(b) {
    const grid = env.canvas?.scene?.grid;
    if (!grid?.size) return Infinity;
    let best = Infinity;
    for (const t of env.canvas.scene.tokens ?? []) {
      if (!t.isOwner) continue;
      const c = t.getCenterPoint?.() ?? { x: t.x, y: t.y };
      const dx = Math.max(b.x - c.x, 0, c.x - (b.x + b.w));
      const dy = Math.max(b.y - c.y, 0, c.y - (b.y + b.h));
      best = Math.min(best, (Math.hypot(dx, dy) / grid.size) * (grid.distance || 5));
    }
    return best;
  }

  // ── Drawing ───────────────────────────────────────────────────────────────────────────────
  function draw() {
    if (!env.canvas?.ready || !env.canvas.scene) { root?.remove(); root = null; return; }
    if (drag) { later(); return; } // a redraw mid-drag would replace the dragged element: retry after it ends
    if (!root) {
      root = doc.createElement("div");
      root.className = "bxf bxf-mapbtns";
      root.style.setProperty("--btn", AREA_COLORS.button);
      root.addEventListener("pointerdown", onEditDown);
      doc.body.append(root);
    }
    const o = env.canvas.clientCoordinatesFromCanvas({ x: 0, y: 0 });
    const k = (env.canvas.clientCoordinatesFromCanvas({ x: 1000, y: 0 }).x - o.x) / 1000;
    const box = (b) => `left:${Math.round(o.x + b.x * k)}px;top:${Math.round(o.y + b.y * k)}px;width:${Math.round(b.w * k)}px;height:${Math.round(b.h * k)}px`;
    const out = [];
    for (const b of list()) {
      if (isGM() && !b.locked) {
        out.push(`<div class="bxf-mapbtn-edit" data-btn-id="${b.id}" style="${box(b)}"><span class="bxf-mapbtn-edit__name">${esc(b.name)}</span>`
          + `<button type="button" class="bxf-mapbtn-edit__lock" data-btn-lock aria-label="${esc(L("BUXA.Btn.Lock"))}">${esc(L("BUXA.Btn.Lock"))}</button><i class="bxf-mapbtn-edit__grip" data-btn-grip></i></div>`);
        continue;
      }
      const lit = hover === b.id;
      if (!buttonShows(b, { isGM: isGM(), nearest: nearest(b), hover: lit })) continue;
      const area = lit || b.looks === "outline" || (isGM() && b.looks === "spot");
      if (area) out.push(`<div class="bxf-mapbtn-area${lit ? " is-lit" : ""}${b.use === "gm" ? " is-gm" : ""}" style="${box(b)}"></div>`);
      if (b.looks === "marker" || b.looks === "label") {
        const icon = b.looks === "marker" && b.icon ? `<img src="${esc(b.icon)}" alt="">` : "";
        out.push(`<div class="bxf-mapbtn${lit ? " is-lit" : ""}${b.use === "gm" ? " is-gm" : ""}" style="left:${Math.round(o.x + (b.x + b.w / 2) * k)}px;top:${Math.round(o.y + b.y * k)}px">${icon}<span><b>${esc(buttonText(b, b.name))}</b>${b.sub ? `<small>${esc(b.sub)}</small>` : ""}</span></div>`);
      }
    }
    root.innerHTML = out.join("");
  }

  // ── Unlocked buttons: drag to move, the grip to resize, Lock ─────────────────────────────────
  function onEditDown(e) {
    const el = e.target.closest?.("[data-btn-id]");
    if (!el || e.button !== 0 || !isGM()) return;
    const b = list().find((x) => x.id === el.dataset.btnId);
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.target.closest("[data-btn-lock]")) return gm.lock(b.id, true);
    const k = (env.canvas.clientCoordinatesFromCanvas({ x: 1000, y: 0 }).x - env.canvas.clientCoordinatesFromCanvas({ x: 0, y: 0 }).x) / 1000;
    drag = { b, el, resize: Boolean(e.target.closest("[data-btn-grip]")), sx: e.clientX, sy: e.clientY, k, next: null };
    doc.addEventListener("pointermove", onEditMove);
    doc.addEventListener("pointerup", onEditUp, { once: true });
  }
  function onEditMove(e) {
    if (!drag) return;
    const dx = (e.clientX - drag.sx) / drag.k;
    const dy = (e.clientY - drag.sy) / drag.k;
    const { b, el } = drag;
    drag.next = drag.resize ? { w: Math.max(10, b.w + dx), h: Math.max(10, b.h + dy) } : { x: b.x + dx, y: b.y + dy };
    if (drag.resize) { el.style.width = `${Math.round(drag.next.w * drag.k)}px`; el.style.height = `${Math.round(drag.next.h * drag.k)}px`; }
    else el.style.translate = `${Math.round(dx * drag.k)}px ${Math.round(dy * drag.k)}px`;
  }
  function onEditUp() {
    doc.removeEventListener("pointermove", onEditMove);
    const d = drag;
    drag = null;
    if (d?.next) gm.move(d.b.id, { x: d.b.x, y: d.b.y, w: d.b.w, h: d.b.h, ...d.next });
    else draw();
  }

  // ── Locked buttons: hover and click through the map ─────────────────────────────────────────
  const onMap = (e) => Boolean(e.target?.closest?.("#board"));
  function hit(e) {
    const p = env.canvas.canvasCoordinatesFromClient({ x: e.clientX, y: e.clientY });
    // The last one in the list (drawn on top) wins where two overlap.
    return [...list()].reverse().find((b) => b.locked && onButton(b, p) && (isGM() || (b.use !== "gm" && (b.shows !== "near" || nearest(b) <= b.near)))) ?? null;
  }

  function onMove(e) {
    const ok = env.canvas?.ready && onMap(e) && tokensTool() && !drag;
    const h = ok ? hit(e) : null;
    doc.getElementById("board")?.classList.toggle("bxf-mapbtn-cursor", Boolean(h));
    if ((h?.id ?? null) !== hover) { hover = h?.id ?? null; draw(); }
  }
  function onDown(e) { press = e.button === 0 && onMap(e) && tokensTool() ? { x: e.clientX, y: e.clientY } : null; }
  async function onUp(e) {
    const p = press;
    press = null;
    if (!p || e.button !== 0 || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6 || !onMap(e) || !tokensTool()) return;
    const b = hit(e);
    if (!b) return;
    const why = buttonRefusal(b, { isGM: isGM(), nearest: nearest(b), pickup: pickup() });
    if (why) return act.notify(L(`BUXA.Btn.Why.${why}`));
    if (b.does === "storage") return act.storage(b);
    if (b.does === "picture") return act.picture(b.target, buttonText(b, b.name));
    return act.journal(b.target);
  }
  function onMenu(e) {
    if (!isGM() || !onMap(e) || !tokensTool()) return;
    const b = hit(e);
    if (b) gm.menu(b, e);
  }

  let timer = null;
  const later = (ms = 120) => { clearTimeout(timer); timer = setTimeout(draw, ms); };

  function mount() {
    doc.addEventListener("pointermove", onMove, { passive: true });
    doc.addEventListener("pointerdown", onDown, true);
    doc.addEventListener("pointerup", onUp, true);
    doc.addEventListener("contextmenu", onMenu, true);
    env.Hooks.on("canvasReady", () => draw());
    // A drag held through a scene change ends here: letting go later would write the old move onto the next scene.
    env.Hooks.on("canvasTearDown", () => { doc.removeEventListener("pointermove", onEditMove); doc.removeEventListener("pointerup", onEditUp); drag = null; root?.remove(); root = null; hover = null; });
    env.Hooks.on("canvasPan", () => draw());
    env.Hooks.on("updateScene", (s, changes) => { if (s.id === env.canvas?.scene?.id && changes.flags?.buxaframework?.buttons !== undefined) later(0); });
    for (const h of ["moveToken", "updateToken", "createToken", "deleteToken", "refreshToken"]) env.Hooks.on(h, () => later());
  }

  return { mount, draw };
}
