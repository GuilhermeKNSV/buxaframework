import { dashesOf, solidsOf } from "../../core/scene/places.mjs";

/**
 * The drawing of city places, in the map itself (owner 2026-12-27: an outline round a house keeps its size and stays on the
 * house at every zoom). Every size here is a part of a grid square, so line, name and house grow and shrink as one picture,
 * and the camera moves them in the same frame as the map. A page element over the map can only follow a frame late.
 * Verified V14: canvas.interface is a child of the stage (client/canvas/groups/interface.mjs), Canvas#pan sets the stage's
 * pivot and scale (board.mjs:1763); PIXI 7.4 beginHole cuts from the shape drawn just before.
 */
const DARK = 0x07090f, INK = 0xf3f1ea, MUTED = 0xa9b2c6;
const colorOf = (hex) => { const n = parseInt(String(hex).replace("#", ""), 16); return Number.isFinite(n) ? n : 0xd9ab52; };

export function createPlaceOutlines({ env }) {
  let root = null;
  let parts = new Map(); // id → { place, fill, line, tag, plate, size, solids, dashes }
  let unit = 100;
  let over = null;
  let fade = 0;

  const alive = () => Boolean(root && !root.destroyed && root.parent === env.canvas?.interface);
  function ready() {
    if (alive()) return true;
    if (!env.canvas?.ready || !env.canvas.interface || !env.PIXI) return false;
    clear();
    root = new env.PIXI.Container();
    root.name = "bxf-places";
    root.eventMode = "none";
    root.zIndex = 4000;
    env.canvas.interface.addChild(root);
    return true;
  }

  /** One place's fill and line, plain or under the mouse. */
  function paint(part) {
    const { place, fill, line } = part, hot = place.id === over, color = colorOf(place.color), solids = part.solids;
    fill.clear();
    for (const s of solids) {
      fill.beginFill(color, hot ? 0.26 : 0.12).drawPolygon(s.outer);
      for (const h of s.holes) fill.beginHole().drawPolygon(h).endHole();
      fill.endFill();
    }
    const w = unit * (hot ? 0.075 : 0.05);
    line.clear();
    for (const [width, ink, alpha] of [[w + unit * 0.06, DARK, 0.7], [w, color, 1]]) {
      line.lineStyle({ width, color: ink, alpha, join: "miter", cap: "butt" });
      if (place.link) for (const p of place.polygons) line.drawPolygon(p);
      else for (const [x0, y0, x1, y1] of part.dashes) line.moveTo(x0, y0).lineTo(x1, y1);
    }
    const { plate, size: [tw, th] } = part;
    plate.clear().beginFill(DARK, 0.92).drawRect(0, 0, tw, th).endFill();
    if (hot) plate.beginFill(color, 0.3).drawRect(0, 0, tw, th).endFill();
  }

  function word(text, size, fill, weight) {
    const Text = env.foundry.canvas?.containers?.PreciseText ?? env.PIXI.Text;
    const t = new Text(text, { fontFamily: "Barlow Condensed, Arial Narrow, sans-serif", fontWeight: weight, fontSize: size, fill });
    t.resolution = Math.max(2, env.devicePixelRatio ?? 1);
    return t;
  }
  function tagOf(place) {
    const { Container, Graphics } = env.PIXI, tag = new Container(), color = colorOf(place.color);
    const name = word(place.name.length > 40 ? `${place.name.slice(0, 39)}…` : place.name, unit * 0.3, INK, "700");
    const note = place.note ? word(place.note, unit * 0.19, MUTED, "500") : null;
    const px = unit * 0.14, py = unit * 0.05, bar = unit * 0.05;
    const w = Math.max(name.width, note?.width ?? 0) + px * 2 + bar, h = name.height + (note?.height ?? 0) + py * 2;
    const plate = new Graphics();
    const edge = new Graphics().lineStyle({ width: unit * 0.014, color, alignment: 0 }).drawRect(0, 0, w, h).lineStyle(0).beginFill(color).drawRect(0, 0, bar, h).endFill();
    name.position.set(bar + px, py);
    note?.position.set(bar + px, py + name.height);
    tag.addChild(plate, edge, name, ...(note ? [note] : []));
    tag.position.set(place.top.x - w / 2, place.top.y - h - unit * 0.08);
    return { tag, plate, size: [w, h] };
  }

  /** places: [{ id, link, polygons, name, note, color, off, top }] */
  function draw(places) {
    if (!ready()) return false;
    unit = env.canvas.grid?.size ?? 100;
    for (const c of root.removeChildren()) c.destroy({ children: true });
    parts = new Map();
    const names = new env.PIXI.Container();
    for (const place of places) {
      const box = new env.PIXI.Container();
      const fill = box.addChild(new env.PIXI.Graphics()), line = box.addChild(new env.PIXI.Graphics());
      box.name = place.id;
      box.alpha = place.off ? 0.55 : 1;
      root.addChild(box);
      const part = { place, fill, line, ...tagOf(place), solids: solidsOf(place.polygons), dashes: place.link ? [] : dashesOf(place.polygons, unit * 0.2, unit * 0.13) };
      names.addChild(part.tag);
      parts.set(place.id, part);
      paint(part);
    }
    root.addChild(names);
    return true;
  }
  function light(id) {
    if (id === over) return;
    const old = parts.get(over);
    over = id;
    if (!alive()) return;
    if (old) paint(old);
    if (parts.has(id)) paint(parts.get(id));
  }

  /** In and out over a few frames, from wherever it stands. */
  function fadeTo(to, ms, then = () => {}) {
    env.cancelAnimationFrame(fade);
    if (!alive()) return then();
    if (env.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) { root.alpha = to; return then(); }
    const from = root.alpha, t0 = env.performance.now();
    const step = (t) => {
      if (!alive()) return;
      const k = Math.min(1, Math.max(0, (t - t0) / ms));
      root.alpha = from + (to - from) * k;
      if (k < 1) fade = env.requestAnimationFrame(step); else then();
    };
    fade = env.requestAnimationFrame(step);
  }
  function show() { const fresh = !alive(); if (!ready()) return; if (fresh) root.alpha = 0; fadeTo(1, 140); }
  function clear() {
    env.cancelAnimationFrame(fade);
    if (root && !root.destroyed) root.destroy({ children: true });
    root = null;
    parts = new Map();
    over = null;
  }
  return { draw, light, show, hide: () => fadeTo(0, 140, clear), clear, root: () => root };
}
