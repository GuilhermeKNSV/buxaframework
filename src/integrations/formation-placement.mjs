import { placementSpot } from "../core/combat/encounter.mjs";
import { unplaced } from "../services/encounter.mjs";

/**
 * Placing a planned group (board 52 B, owner 2026-11-14): every NPC of a plan that joined "not placed" follows the
 * pointer as one formation (each at its plan square, combatant flag `formation` { dx, dy }); one click places them
 * all. A square that is taken or outside the scene shows red; on the click that one stays "not placed" (Place NPCs
 * places it later). Copies the plan did not hide are shown once placed (flag `reveal`). Escape or Cancel stops.
 *
 * deps: { env, encounter: { place(combat, combatant, point, grid, rect, taken) }, notify: { warn } }
 */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const formationOf = (c) => c?.flags?.buxaframework?.formation ?? null;

export function createFormationPlacement({ env, encounter, notify }) {
  const doc = env.document;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  let active = null;

  const takenOf = (scene) => scene.tokens.map((t) => ({ x: t.x, y: t.y, w: t.width * scene.grid.size, h: t.height * scene.grid.size }));

  /** The combatants of this combat waiting in a formation. */
  const waiting = (combat) => combat.turns.filter((c) => unplaced(c) && formationOf(c));

  function place(combat) {
    if (active) return Promise.resolve({ ok: false, reason: "busy" });
    const scene = env.canvas?.scene;
    if (!scene || (combat.scene && combat.scene.id !== scene.id)) return Promise.resolve({ ok: false, reason: "other-scene" });
    const group = waiting(combat);
    if (!group.length) return Promise.resolve({ ok: true, placed: 0 });
    const grid = { size: scene.grid.size };
    const rect = scene.dimensions.sceneRect;
    const sizeOf = (c) => ({ w: c.actor?.prototypeToken?.width ?? 1, h: c.actor?.prototypeToken?.height ?? 1 });
    let last = null;
    let busy = false;

    const ghosts = group.map((c) => {
      const g = doc.createElement("div");
      g.className = "bxf bxf-place-ghost is-group";
      g.style.backgroundImage = `url("${c.actor?.prototypeToken?.texture?.src ?? c.img}")`;
      g.hidden = true;
      return g;
    });
    const bar = doc.createElement("div");
    bar.className = "bxf bxf-place-bar";
    bar.innerHTML = `<span>${L("BUXA.Plan.PlaceTitle")} · <b>${esc(F("BUXA.Plan.PlaceWho", { name: combat.name, n: group.length }))}</b></span><small>${L("BUXA.Plan.PlaceKeys")}</small><button type="button" data-stop>${L("BUXA.Cp.Cancel")}</button>`;
    doc.body.append(...ghosts, bar);

    const board = () => doc.getElementById("board");
    const onBoard = (e) => { const b = board(); return b && (e.target === b || b.contains(e.target)); };
    /** Each member's canvas point for a pointer position: the formation's top-left square is under the pointer. */
    const points = (e) => {
      const p = env.canvas.canvasCoordinatesFromClient({ x: e.clientX, y: e.clientY });
      const ax = Math.floor(p.x / grid.size);
      const ay = Math.floor(p.y / grid.size);
      return group.map((c) => {
        const f = formationOf(c);
        const s = sizeOf(c);
        return { x: (ax + f.dx + s.w / 2) * grid.size, y: (ay + f.dy + s.h / 2) * grid.size };
      });
    };

    function move(e) {
      last = e;
      const show = onBoard(e);
      if (!show) { for (const g of ghosts) g.hidden = true; return; }
      const taken = takenOf(scene);
      points(e).forEach((pt, i) => {
        const size = sizeOf(group[i]);
        const spot = placementSpot(pt, size, grid, rect, taken);
        const at = spot ?? { x: Math.floor(pt.x / grid.size - (size.w - 1) / 2) * grid.size, y: Math.floor(pt.y / grid.size - (size.h - 1) / 2) * grid.size };
        const a = env.canvas.clientCoordinatesFromCanvas(at);
        const b = env.canvas.clientCoordinatesFromCanvas({ x: at.x + size.w * grid.size, y: at.y + size.h * grid.size });
        const g = ghosts[i];
        g.hidden = false;
        g.classList.toggle("is-blocked", !spot);
        Object.assign(g.style, { left: `${a.x}px`, top: `${a.y}px`, width: `${b.x - a.x}px`, height: `${b.y - a.y}px` });
      });
    }

    return new Promise((resolve) => {
      let placed = 0;
      function stop(reason = null) {
        doc.removeEventListener("pointermove", move, true);
        doc.removeEventListener("pointerdown", down, true);
        doc.removeEventListener("keydown", keys, true);
        env.Hooks.off("canvasTearDown", tear);
        for (const g of ghosts) g.remove();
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
        const pts = points(e);
        const taken = takenOf(scene);
        let blocked = 0;
        for (let i = 0; i < group.length; i++) {
          const c = group[i];
          const res = await encounter.place(combat, c, pts[i], grid, rect, taken);
          if (!res.ok) { blocked += 1; continue; }
          placed += 1;
          taken.push(res.rect);
          // Not hidden in the plan: shown now that it stands on the map.
          if (c.flags?.buxaframework?.reveal) {
            await scene.tokens.get(res.tokenId)?.update({ hidden: false }).catch(() => {});
            await c.update({ hidden: false }).catch(() => {});
          }
        }
        busy = false;
        if (blocked) notify.warn(F("BUXA.Plan.SomeBlocked", { n: blocked }));
        stop();
      }
      function keys(e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); stop(); } }
      const tear = () => stop("scene-changed");
      doc.addEventListener("pointermove", move, true);
      doc.addEventListener("pointerdown", down, true);
      doc.addEventListener("keydown", keys, true);
      env.Hooks.on("canvasTearDown", tear);
      active = { stop };
      if (last) move(last);
    });
  }

  return { place, waiting, stop: () => active?.stop() };
}
