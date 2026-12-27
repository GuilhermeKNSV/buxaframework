import { createMapGhost } from "./map-ghost.mjs";
import { createMapStamp } from "./map-stamp.mjs";

/**
 * The editor's hands on the scene: it draws the floor's walls and lights over Foundry's canvas and takes the left mouse button.
 * Wheel, right-drag and everything else stay Foundry's. Two sheets: `base` (drawn again only when walls change or the zoom moves
 * a good step) and `live` (what is under the pointer), so moving the mouse never redraws the whole floor.
 * shape: { t: "line", c, color, w?, alpha? } | { t: "node", x, y, color, s? } | { t: "ring", x, y, r, color, fill? } (r in map
 * pixels) | { t: "dot", x, y, s, color, off? } | { t: "box", c, color } |
 * { t: "poly", pts, color, w, fill } | { t: "tag", x, y, text, color }. Widths and sizes are screen pixels.
 */
const DARK = 0x07090f, STEP = 1.12;
export function createMapCanvas({ env }) {
  const ghost = createMapGhost({ env }), picture = createMapStamp({ env, home: () => (ready() ? root : null) });
  let use = null; // { down, move, up, cancel }
  let words = null, root = null, base = null, live = null, held = false, tick = 0, last = null;
  const sheets = { base: { shapes: [], at: 0 }, live: { shapes: [], at: 0 } };
  const scale = () => env.canvas.stage?.scale.x || 1;

  function ready() {
    if (root && !root.destroyed && root.parent === env.canvas.interface) return true;
    if (!env.canvas.ready || !env.canvas.interface) return false;
    const { Container, Graphics } = env.PIXI;
    root = new Container();
    root.eventMode = "none";
    root.zIndex = 5000;
    base = root.addChild(new Graphics());
    live = root.addChild(new Graphics());
    words = root.addChild(new Container());
    env.canvas.interface.addChild(root);
    return true;
  }

  /** Words on the map keep their size on screen; the same Text is used again, making one is slow. */
  function write(name, tags, px) {
    const old = words.children.filter((t) => t.sheet === name);
    tags.forEach((s, i) => {
      const t = old[i] ?? words.addChild(new env.PIXI.Text("", { fontFamily: "Barlow, Signika, sans-serif", fontSize: 26, fontWeight: "600", fill: 0xffffff, stroke: DARK, strokeThickness: 8, lineJoin: "round" }));
      t.sheet = name; t.visible = true; t.anchor.set(0.5); t.scale.set(px / 2); t.position.set(s.x, s.y);
      if (t.text !== s.text) t.text = s.text;
    });
    for (const t of old.slice(tags.length)) t.visible = false;
  }

  function paint(name) {
    if (!use || !ready()) return;
    const g = name === "base" ? base : live, sheet = sheets[name], px = 1 / scale();
    sheet.at = scale();
    g.clear();
    for (const s of sheet.shapes) if (s.t === "poly") g.lineStyle({ width: (s.w ?? 2) * px, color: s.color, join: "round" }).beginFill(s.color, s.fill ?? 0).drawPolygon(s.pts.flatMap((q) => [q.x, q.y])).endFill();
    write(name, sheet.shapes.filter((s) => s.t === "tag"), px);
    const lines = sheet.shapes.filter((s) => s.t === "line");
    for (const [w, tint] of [[4, DARK], [0, null]]) for (const s of lines) {
      g.lineStyle({ width: ((s.w ?? 4) + w) * px, color: tint ?? s.color, alpha: s.alpha ?? 1, cap: "round" });
      g.moveTo(s.c[0], s.c[1]).lineTo(s.c[2], s.c[3]);
    }
    for (const s of sheet.shapes) {
      if (s.t === "node") {
        const h = ((s.s ?? 9) / 2) * px;
        g.lineStyle({ width: 2 * px, color: s.color }).beginFill(DARK).drawRect(s.x - h, s.y - h, h * 2, h * 2).endFill();
      } else if (s.t === "ring") {
        g.lineStyle({ width: 1.5 * px, color: s.color, alpha: 0.9 }).beginFill(s.color, s.fill ?? 0).drawCircle(s.x, s.y, s.r).endFill();
      } else if (s.t === "dot") {
        g.lineStyle({ width: 3 * px, color: DARK }).beginFill(s.color, s.off ? 0.25 : 1).drawCircle(s.x, s.y, s.s * px).endFill();
      } else if (s.t === "box") {
        const [x1, y1, x2, y2] = s.c;
        g.lineStyle({ width: 1.5 * px, color: s.color }).beginFill(s.color, 0.12).drawRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1)).endFill();
      }
    }
  }
  env.Hooks.on("canvasPan", () => {
    if (!use) return;
    const s = scale();
    for (const n of ["base", "live"]) { const r = s / (sheets[n].at || s); if (r > STEP || r < 1 / STEP) paint(n); }
  });
  env.Hooks.on("canvasReady", () => { paint("base"); paint("live"); });

  const point = (e) => { const q = env.canvas.canvasCoordinatesFromClient({ x: e.clientX, y: e.clientY }); return { x: q.x, y: q.y, sx: e.clientX, sy: e.clientY, shift: e.shiftKey, alt: e.altKey }; };
  const flush = () => { env.cancelAnimationFrame(tick); tick = 0; if (last && use) use.move(point(last)); last = null; };
  function down(e) {
    if (e.button !== 0 || e.target?.id !== "board" || !env.canvas.ready) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    env.document.activeElement?.blur?.();
    held = true;
    use.down(point(e));
  }
  function move(e) {
    if (!held && e.target?.id !== "board") { if (last !== null) return; use.leave(); return; }
    last = e;
    tick ||= env.requestAnimationFrame(flush);
  }
  function up(e) {
    if (e.button !== 0 || !held) return;
    e.stopImmediatePropagation();
    flush();
    held = false;
    if (env.canvas.ready) use.up(point(e)); else use.cancel();
  }
  const lost = () => { if (held) { held = false; use.cancel(); } };
  const EV = [["pointerdown", down], ["pointermove", move], ["pointerup", up], ["pointercancel", lost], ["blur", lost]];
  return {
    ghost, scale,
    start(handlers) { use = handlers; for (const [n, f] of EV) env.addEventListener(n, f, true); },
    stop() {
      if (!use) return;
      for (const [n, f] of EV) env.removeEventListener(n, f, true);
      env.cancelAnimationFrame(tick);
      tick = 0; last = null; held = false; use = null;
      picture.set(null);
      if (root && !root.destroyed) root.destroy({ children: true });
      root = null;
    },
    draw(name, shapes) { sheets[name].shapes = shapes; paint(name); },
    /** The picture of a token or item in hand, where it will stand; null: none. */
    stamp: (thing) => picture.set(thing),
    /** With the scene's grid on, a thing's middle such that its corner sits on the grid; else the point itself. */
    snap(p, { w, h }) {
      const { grid } = env.canvas;
      if (!grid || grid.isGridless || p.alt) return { x: p.x, y: p.y };
      const c = grid.getSnappedPoint({ x: p.x - w / 2, y: p.y - h / 2 }, { mode: env.CONST.GRID_SNAPPING_MODES.TOP_LEFT_CORNER });
      return { x: c.x + w / 2, y: c.y + h / 2 };
    },
    /** Feet (or the scene's unit) to map pixels. */
    unit: () => env.canvas.dimensions.size / env.canvas.dimensions.distance
  };
}
