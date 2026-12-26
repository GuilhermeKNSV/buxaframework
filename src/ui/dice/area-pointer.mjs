import { areaShape, caught } from "../../core/items/play.mjs";
import { notices } from "../base/notices.mjs";

/**
 * A skill with an area (owner 2026-12-22): the shape follows the pointer on the map (a circle within its range, a cone or
 * a line from its user), whoever it catches is marked, and a click takes them. Esc or a right-click cancels; nothing is
 * paid before. Same marks and pointer as picking targets (ui/dice/target-pointer).
 * deps: { env } → place(item, rule) → Promise<[TokenDocument] | null>
 */
export function createAreaPointer({ env }) {
  let stop = null;
  return function place(item, rule) {
    stop?.(null);
    const { canvas, game, document: doc } = env;
    const L = (k) => game.i18n.localize(k);
    if (!canvas?.ready || !canvas.tokens) { notices.warn(L("BUXA.Pick.NoScene")); return Promise.resolve(null); }
    const me = canvas.tokens.controlled.find((t) => t.actor === item.actor) ?? canvas.tokens.placeables.find((t) => t.actor?.uuid === item.actor?.uuid) ?? null;
    // A cone or a line comes out of its user.
    if (!me && rule.shape !== "circle") { notices.warn(L("BUXA.Plus.Cant.no-token")); return Promise.resolve(null); }
    const grid = canvas.grid.size;
    const from = me ? { x: me.x + me.w / 2, y: me.y + me.h / 2, r: Math.max(me.w, me.h) / 2 } : null;
    const view = canvas.app?.view ?? null;
    let at = from ? { x: from.x + grid, y: from.y } : canvas.canvasCoordinatesFromClient({ x: env.window.innerWidth / 2, y: env.window.innerHeight / 2 });

    const el = doc.createElement("div");
    el.className = "bxf bxf-tpick bxf-area";
    doc.body.append(el);
    const client = (p) => canvas.clientCoordinatesFromCanvas(p);
    const who = () => {
      const shape = areaShape(rule, from, at, grid);
      const list = canvas.tokens.placeables.filter((t) => t.actor && t.visible !== false && (game.user.isGM || !t.document.hidden))
        .map((t) => ({ id: t.id, t, x: t.x, y: t.y, w: t.w, h: t.h, disposition: t.document.disposition }));
      return { shape, hit: caught(shape, rule, list, { me: me?.id ?? null, side: me?.document.disposition ?? null, grid }) };
    };
    function draw() {
      const { shape, hit } = who();
      const px = canvas.stage.scale.x;
      const c = shape.kind === "circle" ? client(shape) : null;
      const form = c ? `<circle cx="${c.x}" cy="${c.y}" r="${shape.r * px}"/>` : `<polygon points="${shape.points.map((p) => { const q = client(p); return `${q.x},${q.y}`; }).join(" ")}"/>`;
      const marks = hit.map(({ t }) => { const a = client({ x: t.x, y: t.y }); return `<div class="bxf-tpick__mark" style="left:${a.x}px;top:${a.y}px;width:${t.w * px}px;height:${t.h * px}px"></div>`; }).join("");
      const tip = client(at);
      el.innerHTML = `<svg aria-hidden="true">${form}</svg>${marks}<div class="bxf-tpick__chip" style="left:${tip.x + 18}px;top:${tip.y + 14}px"><span><b>${hit.length}</b></span></div>`;
    }
    return new Promise((resolve) => {
      const onBoard = (e) => (view ? e.target === view : e.target?.closest?.("#board"));
      const finish = (out) => {
        stop = null;
        for (const [type, fn] of listeners) env.window.removeEventListener(type, fn, true);
        env.Hooks?.off?.("canvasPan", hook);
        el.remove();
        resolve(out);
      };
      stop = finish;
      const block = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
      const listeners = [
        ["pointermove", (e) => { at = canvas.canvasCoordinatesFromClient({ x: e.clientX, y: e.clientY }); draw(); }],
        ["pointerdown", (e) => {
          if (!onBoard(e)) return;
          block(e);
          if (e.button === 2) return void finish(null);
          if (e.button !== 0) return;
          at = canvas.canvasCoordinatesFromClient({ x: e.clientX, y: e.clientY });
          const { hit } = who();
          // An empty spot is not a use: move it onto someone, or Esc.
          if (hit.length) finish(hit.map(({ t }) => t.document)); else draw();
        }],
        ["pointerup", (e) => { if (onBoard(e)) e.stopImmediatePropagation(); }],
        ["contextmenu", (e) => { if (onBoard(e)) block(e); }],
        ["keydown", (e) => { if (e.key === "Escape") { block(e); finish(null); } }]
      ];
      for (const [type, fn] of listeners) env.window.addEventListener(type, fn, true);
      const hook = env.Hooks?.on?.("canvasPan", () => draw());
      draw();
    });
  };
}
