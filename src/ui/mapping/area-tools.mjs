import { AREA_COLORS } from "../../core/scene/areas.mjs";
import { planTrap, trapStop } from "../../core/mapping/trapdoors.mjs";
import { areaAt, fallLevel, middle, planArea, planStairs, polygon, rect, stairsLevel } from "../../core/mapping/areas.mjs";

/**
 * The tools that draw an area on the floor: stairs, fall, blocked area and zone. Drag draws a box; clicking corner by corner draws
 * any outline, closed on its first corner, by a double-click or with Enter. A click with Stairs or Trapdoor makes one square.
 * deps: { board, colors, scene(), level(), newId(), name(kind), kind() (of the Zone tool), snap(p, from), reach(), usual(), areas(),
 *         live(shapes), act(make, after), pick(ids), warn(key) }
 */
export const AREA_TOOLS = { stairs: "stairs", fall: "fall", blocked: "forbidden", trap: "trapdoor" };
/** A plain click makes one square of these. */
const ONE = new Set(["stairs", "trapdoor"]), LIKE = { stairs: "teleport", trapdoor: "fall" };
export const toneOf = (kind) => Number.parseInt((AREA_COLORS[LIKE[kind] ?? kind] ?? AREA_COLORS.named).slice(1), 16);
/** One area as the board draws it. */
export const areaShapes = (area, { on = false, color = toneOf(area.kind), tag = "" } = {}) => [
  ...area.outlines.map((pts) => ({ t: "poly", pts, color, w: on ? 3 : 2, fill: on ? 0.3 : 0.16 })),
  ...(tag && area.outlines[0] ? [{ t: "tag", ...middle(area.outlines[0]), text: tag, color }] : [])
];

export function createAreaTool({ colors, scene, level, newId, name, kind, snap, reach, usual, areas, live, act, pick, warn }) {
  let path = null, start = null;
  const outline = (pts) => ({ outlines: [pts], kind: kind() });
  const corners = (s) => [{ x: s.x, y: s.y }, { x: s.x + s.width, y: s.y }, { x: s.x + s.width, y: s.y + s.height }, { x: s.x, y: s.y + s.height }];
  const node = (q) => ({ t: "node", x: q.x, y: q.y, color: colors.on, s: q.kind === "end" ? 13 : 9 });
  function create(shape) {
    const k = kind();
    act(() => {
      const source = scene()._source, at = level();
      if (k === "trapdoor") {
        const stop = trapStop(source, at, shape, fallLevel(source, at));
        if (stop) { warn(stop); return null; }
        return planTrap(source, shape, { name: name(k), level: at, newId });
      }
      if (k !== "stairs") return planArea(source, shape, { kind: k, name: name(k), level: at, newId });
      const to = stairsLevel(source, at);
      if (!to) { warn("NoOtherFloor"); return null; }
      return planStairs(source, shape, { level: at, to, newId });
    }, (plan) => pick(plan.ids));
  }
  const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) <= reach();
  function finish() {
    const pts = path.filter((p, i) => !i || Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y) > 2);
    path = null;
    live();
    if (pts.length > 2) create(polygon(pts));
  }
  return {
    down(p) { start = snap(p, path?.at(-1)); return { kind: "area" }; },
    move(p, drag) {
      const q = snap(p, path?.at(-1));
      if (path) { live([{ t: "poly", pts: [...path, q], color: toneOf(kind()), w: 2, fill: 0.16 }, ...path.map(node), node(path.length > 2 && near(path[0], p) ? { ...path[0], kind: "end" } : q)]); return; }
      if (drag?.moved) { live([...areaShapes(outline(corners(rect(start, q)))), node(q)]); return; }
      const h = usual() / 2;
      live(ONE.has(kind()) ? areaShapes(outline(corners(rect({ x: p.x - h, y: p.y - h }, { x: p.x + h, y: p.y + h })))) : [node(q)]);
    },
    up(p, drag) {
      const q = snap(p, path?.at(-1));
      if (path) { if (path.length > 2 && near(path[0], p)) finish(); else path.push(q); return; }
      if (drag.moved) { const r = rect(start, q); if (r.width > 3 && r.height > 3) create(r); return; }
      const under = areaAt(areas().filter((a) => a.kind === kind()), p);
      if (under) { pick([under.id]); return; }
      const h = usual() / 2;
      if (ONE.has(kind())) create(rect({ x: p.x - h, y: p.y - h }, { x: p.x + h, y: p.y + h })); else path = [q];
    },
    double() { if (path) finish(); },
    finish() { if (!path) return false; finish(); return true; },
    /** → was something being drawn */
    cancel() { const had = Boolean(path); path = null; return had; },
    get busy() { return Boolean(path); }
  };
}
