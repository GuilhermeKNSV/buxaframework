import { MODULE_ID } from "../../data/module.mjs";
import { readButton, buttonShows, buttonRefusal, buttonText } from "../../core/scene/buttons.mjs";
import { AREA_COLORS } from "../../core/scene/areas.mjs";

/**
 * Map buttons on the map (board 105 A): every client draws the buttons of the viewed scene from their Regions (zone
 * kind "button", settings in the region flag `button`) and acts on a click. Nothing is written here; the storage
 * opens through the ground-bag path (the GM checks reach, who may open and keys again), journals open in the Codex,
 * a picture in Foundry's picture window.
 * Drawing: one SVG for outlines and the hover glow (the region's own polygons, so ellipses and polygons light up as
 * drawn) and small HTML markers / labels, both over the map (z 15) and under Foundry's interface. Clicks are read on
 * the map itself (#board): a short left click inside a showing button acts; dragging, the GM's Zones tool and the
 * Regions layer are left alone.
 * Verified V14: RegionDocument#polygonTree.testPoint, #polygons (PIXI polygons in scene pixels), Canvas#
 * canvasCoordinatesFromClient / #clientCoordinatesFromCanvas (client/canvas/board.mjs:1969, 1981).
 * deps: { env, registry, kindOf(region), zonesOpen(), act: { storage(region, b), journal(id), picture(src, title) } }
 */
export function createMapButtons({ env, registry, kindOf, zonesOpen, act }) {
  const doc = env.document;
  const L = (k) => env.game.i18n.localize(k);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const isGM = () => env.game.user.isGM;
  let root = null;
  let hover = null; // region id under the mouse
  let press = null;

  const buttons = () => [...(env.canvas?.scene?.regions ?? [])].filter((r) => kindOf(r) === "button").map((r) => ({ r, b: readButton(r._source?.flags?.[MODULE_ID]?.button) }));
  const inside = (r, p) => { try { return r.polygonTree?.testPoint?.(p) === true; } catch { return false; } };
  const pickup = () => Number(registry.get("lootRules")?.lootDistance) || 5;

  /** Feet from the closest of my tokens on this scene to the button's area (0 inside it). */
  function nearest(r) {
    const b = r.bounds ?? r.object?.bounds;
    const grid = env.canvas?.scene?.grid;
    if (!b || !grid?.size) return Infinity;
    let best = Infinity;
    for (const t of env.canvas.scene.tokens ?? []) {
      if (!t.isOwner) continue;
      const c = t.getCenterPoint?.() ?? { x: t.x, y: t.y };
      const dx = Math.max(b.x - c.x, 0, c.x - (b.x + b.width));
      const dy = Math.max(b.y - c.y, 0, c.y - (b.y + b.height));
      best = Math.min(best, (Math.hypot(dx, dy) / grid.size) * (grid.distance || 5));
    }
    return best;
  }

  // ── Drawing ───────────────────────────────────────────────────────────────────────────────
  function draw() {
    if (!env.canvas?.ready || !env.canvas.scene) { root?.remove(); root = null; return; }
    if (!root) {
      root = doc.createElement("div");
      root.className = "bxf bxf-mapbtns";
      root.style.setProperty("--btn", AREA_COLORS.button);
      doc.body.append(root);
    }
    const o = env.canvas.clientCoordinatesFromCanvas({ x: 0, y: 0 });
    const k = (env.canvas.clientCoordinatesFromCanvas({ x: 1000, y: 0 }).x - o.x) / 1000;
    const paths = [];
    const marks = [];
    for (const { r, b } of buttons()) {
      const lit = hover === r.id;
      if (!buttonShows(b, { isGM: isGM(), nearest: nearest(r), hover: lit })) continue;
      const poly = (r.polygons ?? []).map((p) => `M${Array.from({ length: p.points.length / 2 }, (_, i) => `${p.points[i * 2]},${p.points[i * 2 + 1]}`).join("L")}Z`).join("");
      const line = b.looks === "outline" || (isGM() && b.looks === "spot");
      if (poly && (lit || line)) paths.push(`<path d="${poly}" class="${lit ? "is-lit" : ""}${b.use === "gm" ? " is-gm" : ""}"/>`);
      if (b.looks === "marker" || b.looks === "label") {
        const bb = r.bounds ?? r.object?.bounds;
        if (!bb) continue;
        const p = env.canvas.clientCoordinatesFromCanvas({ x: bb.x + bb.width / 2, y: bb.y });
        const icon = b.looks === "marker" && b.icon ? `<img src="${esc(b.icon)}" alt="">` : "";
        marks.push(`<div class="bxf-mapbtn${lit ? " is-lit" : ""}${b.use === "gm" ? " is-gm" : ""}" style="left:${Math.round(p.x)}px;top:${Math.round(p.y)}px">${icon}<span><b>${esc(buttonText(b, r.name))}</b>${b.sub ? `<small>${esc(b.sub)}</small>` : ""}</span></div>`);
      }
    }
    root.innerHTML = `<svg class="bxf-mapbtns__svg"><g transform="matrix(${k},0,0,${k},${o.x},${o.y})" style="--w:${(2 / k).toFixed(2)}">${paths.join("")}</g></svg>${marks.join("")}`;
  }

  // ── Pointer ───────────────────────────────────────────────────────────────────────────────
  const onMap = (e) => Boolean(e.target?.closest?.("#board"));
  const idle = () => !zonesOpen() && env.ui?.controls?.control?.name !== "regions";
  function hit(e) {
    const p = env.canvas.canvasCoordinatesFromClient({ x: e.clientX, y: e.clientY });
    // The topmost (last drawn) button wins where two overlap.
    return buttons().reverse().find(({ r, b }) => inside(r, p) && (isGM() || b.use !== "gm") && (isGM() || b.shows !== "near" || nearest(r) <= b.near)) ?? null;
  }

  function onMove(e) {
    if (!env.canvas?.ready || !onMap(e) || !idle()) {
      doc.getElementById("board")?.classList.remove("bxf-mapbtn-cursor");
      if (hover) { hover = null; draw(); }
      return;
    }
    const h = hit(e);
    const id = h?.r.id ?? null;
    doc.getElementById("board")?.classList.toggle("bxf-mapbtn-cursor", Boolean(h));
    if (id !== hover) { hover = id; draw(); }
  }

  function onDown(e) { press = e.button === 0 && onMap(e) && idle() ? { x: e.clientX, y: e.clientY } : null; }
  async function onUp(e) {
    const p = press;
    press = null;
    if (!p || e.button !== 0 || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6 || !onMap(e) || !idle()) return;
    const h = hit(e);
    if (!h) return;
    const why = buttonRefusal(h.b, { isGM: isGM(), nearest: nearest(h.r), pickup: pickup() });
    if (why) return act.notify(L(`BUXA.Btn.Why.${why}`));
    if (h.b.does === "storage") return act.storage(h.r, h.b);
    if (h.b.does === "picture") return act.picture(h.b.target, buttonText(h.b, h.r.name));
    return act.journal(h.b.target);
  }

  let timer = null;
  const later = (ms = 120) => { clearTimeout(timer); timer = setTimeout(draw, ms); };

  function mount() {
    doc.addEventListener("pointermove", onMove, { passive: true });
    doc.addEventListener("pointerdown", onDown, true);
    doc.addEventListener("pointerup", onUp, true);
    env.Hooks.on("canvasReady", () => draw());
    env.Hooks.on("canvasTearDown", () => { root?.remove(); root = null; hover = null; });
    env.Hooks.on("canvasPan", () => draw());
    for (const h of ["createRegion", "updateRegion", "deleteRegion"]) env.Hooks.on(h, () => later(0));
    for (const h of ["moveToken", "updateToken", "createToken", "deleteToken", "refreshToken"]) env.Hooks.on(h, () => later());
  }

  return { mount, draw };
}
