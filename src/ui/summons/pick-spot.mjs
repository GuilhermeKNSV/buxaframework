import { spotOk, nearestSpot } from "../../core/summons/pose.mjs";
import { isPicture } from "../../core/summons/summon.mjs";

/**
 * Where a physical summon appears (owner 2026-12-23): after the skill or item is used, the summon hangs on the mouse
 * and a click on a lit square places it. Right-click or Escape leaves it to Buxa: the free square closest to the
 * summoner. Buxa's windows step aside meanwhile.
 * Verified V14: canvas.interface.grid highlight layers (addHighlightLayer / highlightPosition / clearHighlightLayer /
 * destroyHighlightLayer), canvas.canvasCoordinatesFromClient, canvas.clientCoordinatesFromCanvas.
 */
const LAYER = "bxf-summon-spots";

/** A token's rect in squares. */
export const squareRect = (t, g) => ({ x: t.x / g, y: t.y / g, w: t.width, h: t.height });
/** The tokens in the way on a map (pictures on another token take no room). */
export const takenOn = (scene) => [...(scene?.tokens ?? [])].filter((t) => !isPicture(t)).map((t) => squareRect(t, scene.grid.size));

/** The summon's free square: the one asked for when it is allowed, else the closest free one. → { x, y } pixels */
export function placeFor(scene, by, size, range, point = null) {
  const g = scene.grid.size;
  const ctx = { by: by ? squareRect(by, g) : null, taken: takenOn(scene), range };
  const asked = point && Number.isFinite(point.x) && Number.isFinite(point.y) ? { x: Math.round(point.x / g), y: Math.round(point.y / g), ...size } : null;
  const at = asked && spotOk(asked, ctx) ? asked : nearestSpot(size, ctx) ?? nearestSpot(size, { ...ctx, range: 30 });
  if (at) return { x: at.x * g, y: at.y * g };
  const r = scene.dimensions.sceneRect;
  return by ? { x: by.x + by.width * g, y: by.y } : { x: Math.ceil(r.x / g) * g, y: Math.ceil(r.y / g) * g };
}

/** → { x, y } (pixels, top-left) of the square clicked, null when left to Buxa. */
export function pickSpot({ env, img, size, by, range, color }) {
  const { canvas, document: doc } = env;
  const scene = canvas?.scene;
  const board = doc.getElementById("board");
  if (!canvas?.ready || !board || !by) return Promise.resolve(null);
  const g = scene.grid.size;
  const ctx = { by: squareRect(by, g), taken: takenOn(scene), range };
  const grid = canvas.interface.grid;
  grid.addHighlightLayer(LAYER);
  const reach = range + Math.ceil(Math.max(size.w, size.h));
  const lit = new Set();
  for (let y = Math.floor(ctx.by.y) - reach; y <= ctx.by.y + ctx.by.h + range; y++) for (let x = Math.floor(ctx.by.x) - reach; x <= ctx.by.x + ctx.by.w + range; x++) {
    if (!spotOk({ x, y, ...size }, ctx)) continue;
    for (let j = 0; j < size.h; j++) for (let i = 0; i < size.w; i++) lit.add(`${x + i}:${y + j}`);
  }
  for (const k of lit) { const [x, y] = k.split(":").map(Number); grid.highlightPosition(LAYER, { x: x * g, y: y * g, color, alpha: 0.24, border: color }); }

  const tucked = [...doc.querySelectorAll(".application:not(.bxf-tucked)")].filter((el) => el.querySelector(":scope > .window-header"));
  for (const el of tucked) el.classList.add("bxf-tucked");
  doc.body.classList.add("bxf-spotting");
  const ghost = doc.createElement("div");
  ghost.className = "bxf bxf-spot";
  ghost.innerHTML = `<img src="${env.foundry.utils.escapeHTML(img)}" alt="">`;
  ghost.hidden = true;
  doc.body.append(ghost);

  return new Promise((resolve) => {
    let at = null;
    let ok = false;
    let last = null;
    const move = (e) => {
      if (e) last = { x: e.clientX, y: e.clientY };
      if (!last) return;
      const p = canvas.canvasCoordinatesFromClient(last);
      at = { x: Math.round(p.x / g - size.w / 2), y: Math.round(p.y / g - size.h / 2) };
      ok = spotOk({ ...at, ...size }, ctx);
      const a = canvas.clientCoordinatesFromCanvas({ x: at.x * g, y: at.y * g });
      const b = canvas.clientCoordinatesFromCanvas({ x: (at.x + size.w) * g, y: (at.y + size.h) * g });
      ghost.hidden = false;
      ghost.classList.toggle("is-bad", !ok);
      Object.assign(ghost.style, { left: `${a.x}px`, top: `${a.y}px`, width: `${b.x - a.x}px`, height: `${b.y - a.y}px` });
    };
    const onBoard = (e) => e.target === board || board.contains(e.target);
    const press = (e) => {
      if (!onBoard(e)) return;
      if (e.button === 0) { e.preventDefault(); e.stopImmediatePropagation(); move(e); if (ok) end({ x: at.x * g, y: at.y * g }); }
      if (e.button === 2) { e.preventDefault(); e.stopImmediatePropagation(); end(null); }
    };
    const key = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); end(null); } };
    const pan = () => move(null);
    const gone = () => end(null);
    function end(result) {
      doc.removeEventListener("pointermove", move, true);
      doc.removeEventListener("pointerdown", press, true);
      doc.removeEventListener("keydown", key, true);
      env.Hooks.off("canvasPan", pan);
      env.Hooks.off("canvasTearDown", gone);
      ghost.remove();
      doc.body.classList.remove("bxf-spotting");
      if (canvas.interface?.grid && !canvas.interface.grid.destroyed) canvas.interface.grid.destroyHighlightLayer(LAYER);
      for (const el of tucked) { el.classList.remove("bxf-tucked"); el.classList.add("bxf-untucked"); setTimeout(() => el.classList.remove("bxf-untucked"), 220); }
      resolve(result);
    }
    doc.addEventListener("pointermove", move, true);
    doc.addEventListener("pointerdown", press, true);
    doc.addEventListener("keydown", key, true);
    env.Hooks.on("canvasPan", pan);
    env.Hooks.on("canvasTearDown", gone);
  });
}
