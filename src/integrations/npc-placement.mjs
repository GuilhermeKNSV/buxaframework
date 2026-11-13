import { placementSpot } from "../core/combat/encounter.mjs";
import { unplaced } from "../services/encounter.mjs";

/**
 * "Place NPCs" (M10-4, board 36; combat-death R4, R30): each NPC that joined without a token follows the pointer as
 * a ghost; a click places it (hidden, unlinked, on no other token, inside the scene), Escape or Cancel stops. Tokens
 * already placed stay. A spot that is taken shows the ghost in red and does nothing.
 *
 * deps: { env, encounter: { place(combat, combatant, point, grid, rect, taken) }, notify: { warn }, why(code) }
 */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function createNpcPlacement({ env, encounter, notify, why = (c) => c }) {
  const doc = env.document;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  let active = null;

  const taken = (scene) => scene.tokens.map((t) => ({ x: t.x, y: t.y, w: t.width * scene.grid.size, h: t.height * scene.grid.size }));

  function place(combat) {
    if (active) return Promise.resolve({ ok: false, reason: "busy" });
    const scene = env.canvas?.scene;
    if (!scene || (combat.scene && combat.scene.id !== scene.id)) return Promise.resolve({ ok: false, reason: "other-scene" });
    const queue = combat.turns.filter(unplaced);
    if (!queue.length) return Promise.resolve({ ok: true, placed: 0 });
    const grid = { size: scene.grid.size };
    const rect = scene.dimensions.sceneRect;
    const total = queue.length;
    let placed = 0;
    let busy = false;
    let last = null;
    let stopped = false;

    const ghost = doc.createElement("div");
    ghost.className = "bxf bxf-place-ghost";
    const bar = doc.createElement("div");
    bar.className = "bxf bxf-place-bar";
    doc.body.append(ghost, bar);

    const board = () => doc.getElementById("board");
    const onBoard = (e) => { const b = board(); return b && (e.target === b || b.contains(e.target)); };
    const current = () => queue[0];
    function drawBar() {
      const c = current();
      bar.innerHTML = `<span>${L("BUXA.Cp.PlaceTitle")} · <b>${F("BUXA.Cp.PlaceWho", { name: esc(c.name), n: total - queue.length + 1, total })}</b></span><small>${L("BUXA.Cp.PlaceKeys")}</small><button type="button" data-stop>${L("BUXA.Cp.Cancel")}</button>`;
      const tok = c.actor?.prototypeToken;
      ghost.style.backgroundImage = `url("${tok?.texture?.src ?? c.img}")`;
      ghost.dataset.w = tok?.width ?? 1;
      ghost.dataset.h = tok?.height ?? 1;
    }
    function move(e) {
      last = e;
      if (!onBoard(e)) { ghost.hidden = true; return; }
      const c = current();
      const p = env.canvas.canvasCoordinatesFromClient({ x: e.clientX, y: e.clientY });
      const size = { w: Number(ghost.dataset.w) || 1, h: Number(ghost.dataset.h) || 1 };
      const spot = placementSpot(p, size, grid, rect, taken(scene));
      const at = spot ?? { x: Math.floor(p.x / grid.size) * grid.size, y: Math.floor(p.y / grid.size) * grid.size };
      const a = env.canvas.clientCoordinatesFromCanvas(at);
      const b = env.canvas.clientCoordinatesFromCanvas({ x: at.x + size.w * grid.size, y: at.y + size.h * grid.size });
      ghost.hidden = !c;
      ghost.classList.toggle("is-blocked", !spot);
      Object.assign(ghost.style, { left: `${a.x}px`, top: `${a.y}px`, width: `${b.x - a.x}px`, height: `${b.y - a.y}px` });
    }

    return new Promise((resolve) => {
      function stop(reason = null) {
        stopped = true;
        doc.removeEventListener("pointermove", move, true);
        doc.removeEventListener("pointerdown", down, true);
        doc.removeEventListener("keydown", keys, true);
        env.Hooks.off("canvasTearDown", tear);
        ghost.remove();
        bar.remove();
        active = null;
        resolve(reason ? { ok: false, reason, placed } : { ok: true, placed });
      }
      async function down(e) {
        if (e.target.closest?.("[data-stop]")) { e.preventDefault(); stop(); return; }
        if (e.button !== 0 || !onBoard(e) || busy) return;
        e.preventDefault();
        e.stopPropagation();
        busy = true;
        const p = env.canvas.canvasCoordinatesFromClient({ x: e.clientX, y: e.clientY });
        const res = await encounter.place(combat, current(), p, grid, rect, taken(scene));
        busy = false;
        // Escape or a scene change while placing: the token already made stays; nothing else runs.
        if (stopped) return;
        if (!res.ok) { notify.warn(why(res.reason)); return; }
        queue.shift();
        placed += 1;
        if (!queue.length) { stop(); return; }
        drawBar();
        if (last) move(last);
      }
      function keys(e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); stop(); } }
      const tear = () => stop("scene-changed");
      doc.addEventListener("pointermove", move, true);
      doc.addEventListener("pointerdown", down, true);
      doc.addEventListener("keydown", keys, true);
      env.Hooks.on("canvasTearDown", tear);
      active = { stop };
      drawBar();
      ghost.hidden = true;
    });
  }

  return { place, stop: () => active?.stop() };
}
