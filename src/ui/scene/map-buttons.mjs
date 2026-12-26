import { buttonShows, buttonReady, buttonRefusal, buttonText, buttonGap } from "../../core/scene/buttons.mjs";
import { AREA_COLORS } from "../../core/scene/areas.mjs";
import { esc } from "../../core/html.mjs";
import { onEscape } from "../base/escape-stack.mjs";

/**
 * Map buttons on the map (board 105; owner 2026-12-22: "just a button I move around; click it and it works", no area,
 * no lock). Every client draws the viewed scene's buttons (scene flag `buttons`, core/scene/buttons).
 * - A click opens it. The GM drags it anywhere (Escape puts it back) and right-clicks it for Settings and Remove; a
 *   player can only click.
 * - Only with the Tokens tool: with walls, lights, drawing… the mouse goes through to the map.
 * Verified V14: Canvas#canvasCoordinatesFromClient (client/canvas/board.mjs:1981), Canvas#pan (board.mjs:1753);
 * the wheel zooms only over #board (helpers/interaction/mouse-manager.mjs:40).
 * deps: { env, registry, list() → the scene's buttons, act: { notify, shop(b), storage(b), journal(id), picture(src, title) },
 *   gm: { move(id, { x, y }), settings(b), menu(b, event) } }
 */
export const DOES_ICON = Object.freeze({ shop: "fa-store", storage: "fa-box-open", board: "fa-thumbtack", journal: "fa-book-open", picture: "fa-image" });
const DRAG_FROM = 5;

export function createMapButtons({ env, registry, list, act, gm }) {
  const doc = env.document;
  const L = (k) => env.game.i18n.localize(k);
  const isGM = () => env.game.user.isGM;
  const plates = new Map(); // id → { el, html }
  let root = null;
  let press = null; // { b, el, x, y, moved, at, off }
  let dropped = null; // where a button was let go, until the scene has it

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
      best = Math.min(best, (buttonGap(b, c, grid.size) / grid.size) * (grid.distance || 5));
    }
    return best;
  }

  // ── Drawing ───────────────────────────────────────────────────────────────────────────────
  function face(b) {
    const alone = b.looks === "icon";
    const icon = b.looks === "label" ? "" : b.icon ? `<img src="${esc(b.icon)}" alt="" draggable="false">` : alone ? `<i class="fa-solid ${DOES_ICON[b.does]}" aria-hidden="true"></i>` : "";
    return `${icon}${alone ? "" : `<span><b>${esc(buttonText(b, b.name))}</b>${b.sub ? `<small>${esc(b.sub)}</small>` : ""}</span>`}`;
  }
  function clear() {
    root?.remove();
    root = null;
    plates.clear();
  }
  function draw() {
    if (!env.canvas?.ready || !env.canvas.scene) { clear(); return; }
    if (!root) {
      root = doc.createElement("div");
      root.className = "bxf bxf-mapbtns";
      root.style.setProperty("--btn", AREA_COLORS.button);
      root.addEventListener("pointerdown", onDown);
      root.addEventListener("contextmenu", onMenu);
      root.addEventListener("wheel", onWheel, { passive: true });
      doc.body.append(root);
    }
    root.classList.toggle("is-off", !tokensTool());
    // The camera's own numbers: clientCoordinatesFromCanvas is still the last frame's when canvasPan fires.
    const { pivot, position, scale } = env.canvas.stage;
    const zoom = scale.x;
    const o = { x: position.x - pivot.x * zoom, y: position.y - pivot.y * zoom };
    // It grows and shrinks with the map, but always stays readable.
    root.style.setProperty("--zoom", Math.min(1.5, Math.max(0.75, zoom)).toFixed(3));
    const seen = new Set();
    for (const b of list()) {
      if (!buttonShows(b, { isGM: isGM(), nearest: nearest(b), hover: true })) continue;
      seen.add(b.id);
      let plate = plates.get(b.id);
      if (!plate) {
        const el = doc.createElement("div");
        el.dataset.btnId = b.id;
        el.setAttribute("role", "button");
        plate = { el, html: null };
        plates.set(b.id, plate);
        root.append(el);
      }
      const { el } = plate;
      const html = face(b);
      if (plate.html !== html) { el.innerHTML = html; plate.html = html; }
      el.className = `bxf-mapbtn${b.looks === "icon" ? " is-icon" : ""}${b.use === "gm" ? " is-gm" : ""}${b.shows === "hover" && !isGM() ? " is-shy" : ""}${press?.moved && press.b.id === b.id ? " is-held" : ""}`;
      el.setAttribute("aria-label", buttonText(b, b.name));
      const p = press?.moved && press.b.id === b.id ? press.at : dropped?.id === b.id ? dropped : b;
      el.style.left = `${Math.round(o.x + p.x * zoom)}px`;
      el.style.top = `${Math.round(o.y + p.y * zoom)}px`;
    }
    for (const [id, { el }] of plates) if (!seen.has(id)) { el.remove(); plates.delete(id); }
  }

  // ── Press: a click opens it, the GM's drag moves it ─────────────────────────────────────────
  const buttonAt = (e) => list().find((b) => b.id === e.target.closest?.("[data-btn-id]")?.dataset.btnId) ?? null;
  const point = (e) => env.canvas.canvasCoordinatesFromClient({ x: e.clientX, y: e.clientY });
  function onDown(e) {
    const b = buttonAt(e);
    if (!b || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    letGo();
    const p = point(e);
    press = { b, x: e.clientX, y: e.clientY, moved: false, at: b, grab: { x: b.x - p.x, y: b.y - p.y }, off: onEscape(() => { const held = press?.moved; letGo(); draw(); return Boolean(held); }) };
    doc.addEventListener("pointermove", onMove);
    doc.addEventListener("pointerup", onUp);
    doc.addEventListener("pointercancel", onUp);
  }
  function letGo() {
    press?.off();
    press = null;
    doc.removeEventListener("pointermove", onMove);
    doc.removeEventListener("pointerup", onUp);
    doc.removeEventListener("pointercancel", onUp);
  }
  function onMove(e) {
    if (!press || !isGM()) return;
    if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) < DRAG_FROM) return;
    press.moved = true;
    const p = point(e);
    press.at = { x: p.x + press.grab.x, y: p.y + press.grab.y };
    draw();
  }
  async function onUp(e) {
    const p = press;
    letGo();
    if (!p) return;
    if (e.type === "pointercancel") { draw(); return; }
    if (!p.moved) { if (buttonAt(e)?.id === p.b.id) use(p.b); return; }
    const mine = { id: p.b.id, x: Math.round(p.at.x), y: Math.round(p.at.y) };
    dropped = mine;
    draw();
    try { await gm.move(mine.id, { x: mine.x, y: mine.y }); } finally { if (dropped === mine) dropped = null; draw(); }
  }
  function use(b) {
    const why = buttonRefusal(b, { isGM: isGM(), nearest: nearest(b), pickup: pickup() });
    if (why) return act.notify(L(`BUXA.Btn.Why.${why}`));
    // The GM's click on one that opens nothing yet goes to where that is set.
    if (!buttonReady(b)) return gm.settings(b);
    if (b.does === "shop") return act.shop(b);
    if (b.does === "storage") return act.storage(b);
    if (b.does === "picture") return act.picture(b.target, buttonText(b, b.name));
    return act.journal(b.target);
  }
  function onMenu(e) {
    e.preventDefault();
    e.stopPropagation();
    const b = isGM() ? buttonAt(e) : null;
    if (b) gm.menu(b, e);
  }
  /** Foundry zooms only when the map itself is under the pointer: the plates step aside for this one event. */
  function onWheel() {
    root.classList.add("is-off");
    setTimeout(draw, 0);
  }

  let timer = null;
  const later = (ms = 120) => { clearTimeout(timer); timer = setTimeout(draw, ms); };

  function mount() {
    env.Hooks.on("canvasReady", () => draw());
    // A drag held through a scene change ends here: letting go later would write the old move onto the next scene.
    env.Hooks.on("canvasTearDown", () => { letGo(); dropped = null; clear(); });
    env.Hooks.on("canvasPan", () => draw());
    env.Hooks.on("renderSceneControls", () => draw());
    env.Hooks.on("updateScene", (s, changes) => { if (s.id === env.canvas?.scene?.id && changes.flags?.buxaframework?.buttons !== undefined) later(0); });
    for (const h of ["moveToken", "updateToken", "createToken", "deleteToken", "refreshToken"]) env.Hooks.on(h, () => later());
  }

  return { mount, draw };
}
