import { areaAt, areasOf, bendable, bendShape, inside, moveShape, outlineOf, planErase } from "../../core/mapping/areas.mjs";
import { LIGHTS, lightsOf, planLight, planUpdate, planWalls, wallsOf } from "../../core/mapping/objects.mjs";
import { LOOKS } from "../../core/mapping/parse.mjs";
import { joinGaps, moveCorner, moveWalls, paint, paintPreview, slideOpening, snapPoint, splitWall, wallAt } from "../../core/mapping/walls.mjs";

import { outlineOfThing, planEraseThings, planThings, sized, spun, thingAt, thingsOf } from "../../core/mapping/things.mjs";
import { AREA_TOOLS, areaShapes, createAreaTool } from "./area-tools.mjs";
import { createPlaceTool } from "./place-tool.mjs";

/**
 * The editor's tools on the map (plan decision 16). Every action is one edit and one undo; edits run one after the other, each
 * on the walls the last one left.
 * deps: { env, board, colors, scene(), level(), mapId(), commit(plan), newId(), onSelect(), onTool(id), fail(error),
 *         name(kind) (of a new area), tag(area) (its words on the map), warn(key), onPlace() (what is in hand to be placed changed) }
 */
export const TOOLS = [
  { id: "select", icon: "arrow-pointer" }, { id: "wall", icon: "block-brick" }, { id: "door", icon: "door-closed" },
  { id: "window", icon: "table-cells-large" }, { id: "light", icon: "lightbulb" },
  { id: "stairs", icon: "stairs" }, { id: "fall", icon: "person-falling" }, { id: "blocked", icon: "ban" }, { id: "zone", icon: "vector-square" },
  { id: "trap", icon: "dungeon" }, { id: "place", icon: "chess-pawn", key: "P" }
];
const REACH = 12, CLICK = 5, DOUBLE = 350, CALM = 220;
const far = (a, b) => Math.hypot(a.sx - b.sx, a.sy - b.sy) > CLICK;
const KINDS = ["walls", "lights", "regions", "things"], none = () => ({ walls: new Set(), lights: new Set(), regions: new Set(), things: new Set() });
const NONE = { update: [], create: [], remove: [] };

export function createMapTools({ env, board, colors, scene, level, mapId, commit, newId, onSelect, onTool, fail, name, tag, warn, onPlace }) {
  let tool = "select", preset = "torch", walls = [], lights = [], areas = [], things = [], zone = "shop", chain = null, drag = null, over = null, before = null, hidden = "";
  let sel = none();
  const reach = () => REACH / board.scale();
  const usual = () => board.unit() * 5;
  const tone = (w) => colors[w.kind] ?? colors.wall;
  const look = (kind) => ({ kind, ...LOOKS[kind] });

  // Drawing -----------------------------------------------------------------------------------------------------------
  function base(skip = new Set()) {
    hidden = [...skip].join();
    const k = board.scale(), shapes = [], seen = new Set();
    for (const a of [...areas].sort((x, y) => y.size - x.size)) if (!skip.has(a.id)) shapes.push(...areaShapes(a, { on: sel.regions.has(a.id), tag: tag(a) }));
    for (const w of walls) if (!skip.has(w.id)) shapes.push({ t: "line", c: w.c, color: sel.walls.has(w.id) ? colors.on : tone(w), w: sel.walls.has(w.id) ? 6 : 4 });
    for (const w of walls) {
      // Corners only where there is room for them.
      if (skip.has(w.id) || (Math.hypot(w.c[2] - w.c[0], w.c[3] - w.c[1]) * k < 22 && !sel.walls.has(w.id))) continue;
      for (const i of [0, 2]) {
        const key = `${w.c[i]},${w.c[i + 1]}`;
        if (seen.has(key)) continue;
        seen.add(key);
        shapes.push({ t: "node", x: w.c[i], y: w.c[i + 1], color: sel.walls.has(w.id) ? colors.on : tone(w) });
      }
    }
    for (const l of lights) {
      if (skip.has(l.id)) continue;
      const on = sel.lights.has(l.id);
      if (on) shapes.push(...rings(l, l.config));
      shapes.push({ t: "dot", x: l.x, y: l.y, s: on ? 11 : 9, color: on ? colors.on : colors.light, off: l.hidden });
    }
    for (const t of things) if (sel.things.has(t.id) && !skip.has(t.id) && !draft.has(t.id)) shapes.push(frame(t));
    const one = single();
    if (one && !skip.has(one.id)) for (const q of outlineOf(one.shapes[0])) shapes.push({ t: "node", x: q.x, y: q.y, color: colors.on });
    board.draw("base", shapes);
  }
  const frame = (t, fill = 0) => ({ t: "poly", pts: outlineOfThing(t), color: colors.on, w: 2, fill });
  const rings = (at, { bright, dim }) => [dim, bright].filter((r) => r > 0).map((r) => ({ t: "ring", x: at.x, y: at.y, r: r * board.unit(), color: colors.light }));
  const live = (shapes = []) => board.draw("live", shapes);
  /** The walls as they would be after an edit; the old ones step aside while it is shown. */
  function show(edit, more = [], gone = []) {
    const e = edit ?? NONE, of = new Map(walls.map((w) => [w.id, w])), skip = new Set([...e.update.map((u) => u.id), ...e.remove, ...gone]);
    if ([...skip].join() !== hidden) base(skip);
    const now = [...e.update.map((u) => ({ ...of.get(u.id), c: u.c })), ...e.create];
    live([...now.map((w) => ({ t: "line", c: w.c, color: colors[w.kind] ?? colors.wall, w: 6 })), ...now.flatMap((w) => [0, 2].map((i) => ({ t: "node", x: w.c[i], y: w.c[i + 1], color: colors.on }))), ...more]);
  }
  const guides = (q) => [...(q.guides ?? []).map((c) => ({ t: "line", c, color: colors.guide, w: 1, alpha: 0.7 })), { t: "node", x: q.x, y: q.y, color: q.kind === "free" ? colors.wall : colors.on, s: q.kind === "end" ? 13 : 9 }];

  // Edits -------------------------------------------------------------------------------------------------------------
  let tail = Promise.resolve(), waiting = 0;
  const read = () => { const s = scene()._source; walls = wallsOf(s, level()); lights = lightsOf(s, level()); areas = areasOf(s, level()); things = thingsOf(s, level()); };
  /** make() → { edit, from? } for walls, or a whole plan, from the walls as they are when its turn comes. */
  function act(make, after = null) {
    waiting += 1;
    tail = tail.then(async () => {
      read();
      const m = await make();
      const plan = m?.edit ? planWalls(scene()._source, m.edit, { newId, mapId: mapId(), level: level(), from: m.from }) : m?.steps?.length ? m : null;
      if (plan) { await commit(plan); after?.(plan); }
    }).catch(fail).finally(() => { waiting -= 1; if (!waiting) refresh(); });
    return tail;
  }
  function refresh() {
    read();
    for (const [name, list] of [["walls", walls], ["lights", lights], ["regions", areas], ["things", things]]) for (const id of sel[name]) if (!list.some((d) => d.id === id)) sel[name].delete(id);
    if (!drag) { base(); if (!chain && !AREA.busy) live(); }
    onSelect();
  }
  function select(next, add = false) {
    if (!add) sel = none();
    for (const k of KINDS) for (const id of next?.[k] ?? []) if (add && sel[k].has(id)) sel[k].delete(id); else sel[k].add(id);
    base();
    onSelect();
  }

  // What is under the pointer -----------------------------------------------------------------------------------------
  const cornerAt = (p) => {
    let best = null;
    for (const w of walls) for (const i of [0, 2]) {
      const d = Math.hypot(w.c[i] - p.x, w.c[i + 1] - p.y);
      // Of two walls that meet, the opening wins: its ends slide along the wall.
      if (d <= reach() && (!best || d < best.d - 1 || (d < best.d + 1 && w.kind !== "wall" && best.wall.kind === "wall"))) best = { wall: w, i, d, x: w.c[i], y: w.c[i + 1] };
    }
    return best;
  };
  const lightAt = (p) => lights.find((l) => Math.hypot(l.x - p.x, l.y - p.y) <= reach());
  const rimAt = (p) => lights.filter((l) => sel.lights.has(l.id)).find((l) => ["dim", "bright"].some((k) => l.config[k] > 0 && Math.abs(Math.hypot(l.x - p.x, l.y - p.y) - l.config[k] * board.unit()) <= reach() / 1.5));

  /** The one selected area whose corners can be dragged. */
  const single = () => { const a = sel.regions.size === 1 && !sel.walls.size && !sel.lights.size && !sel.things.size ? areas.find((x) => sel.regions.has(x.id)) : null; return a?.shapes.length === 1 && bendable(a.shapes[0]) ? a : null; };
  const bendAt = (p) => { const a = single(), i = a ? outlineOf(a.shapes[0]).findIndex((q) => Math.hypot(q.x - p.x, q.y - p.y) <= reach()) : -1; return i < 0 ? null : { area: a, i }; };
  const heldArea = (p) => areas.find((a) => sel.regions.has(a.id) && a.outlines.some((o) => inside(o, p)));
  const shifted = (a, dx, dy) => ({ ...a, outlines: a.outlines.map((o) => o.map((q) => ({ x: q.x + dx, y: q.y + dy }))) });

  // Tokens and items: size and turn -------------------------------------------------------------------------------------
  // Keys come fast: the frame follows at once, and one edit is made when they stop.
  const draft = new Map();
  let calm = 0, typed = 0;
  const chosen = () => things.filter((t) => sel.things.has(t.id)).map((t) => draft.get(t.id) ?? t);
  function nudge(how, dir) {
    if (tool === "place") return PLACE[how](dir);
    const list = chosen();
    if (!list.length || drag) return false;
    const first = !draft.size;
    for (const t of list) draft.set(t.id, (how === "size" ? sized : spun)(t, dir));
    if (first) base();
    live(chosen().map((t) => frame(t)));
    onSelect();
    typed += 1;
    env.clearTimeout(calm);
    calm = env.setTimeout(() => { const mine = typed, next = [...draft.values()]; act(() => planThings(scene()._source, next)).then(() => { if (mine === typed) { draft.clear(); refresh(); } }); }, CALM);
    return true;
  }

  // Select ------------------------------------------------------------------------------------------------------------
  const SELECT = {
    down(p) {
      const bend = p.shift ? null : bendAt(p);
      if (bend) return { kind: "bend", ...bend };
      const light = lightAt(p);
      if (light) {
        if (p.shift || !sel.lights.has(light.id)) select({ lights: [light.id] }, p.shift);
        return { kind: "items", at: { x: light.x, y: light.y } };
      }
      const rim = rimAt(p);
      if (rim) return { kind: "rim", light: rim, key: rim.config.bright > 0 && Math.abs(Math.hypot(rim.x - p.x, rim.y - p.y) - rim.config.bright * board.unit()) <= reach() / 1.5 ? "bright" : "dim" };
      const corner = p.shift ? null : cornerAt(p);
      if (corner) {
        select({ walls: [corner.wall.id] });
        // An opening in a wall slides along it; one that stands alone is dragged by its corner.
        const straight = corner.wall.kind !== "wall" && walls.some((w) => w !== corner.wall && [0, 2].some((i) => Math.hypot(w.c[i] - corner.x, w.c[i + 1] - corner.y) <= 2));
        return { kind: straight ? "end" : "corner", wall: corner.wall, i: corner.i, at: { x: corner.x, y: corner.y } };
      }
      const thing = thingAt(things, p);
      if (thing) {
        if (p.shift || !sel.things.has(thing.id)) select({ things: [thing.id] }, p.shift);
        return { kind: "items", thing, at: { x: thing.x, y: thing.y } };
      }
      const hit = wallAt(walls, p, reach());
      if (!hit) {
        // An area is picked by a click, so a box can still be dragged inside a large one; a picked one is dragged from anywhere in it.
        const held = p.shift ? null : heldArea(p);
        return held ? { kind: "items", area: held, at: { ...held.outlines[0][0] } } : { kind: "box" };
      }
      if (p.shift || !sel.walls.has(hit.wall.id)) select({ walls: [hit.wall.id] }, p.shift);
      const alone = sel.walls.size === 1 && !sel.lights.size && !sel.regions.size && !sel.things.size;
      return { kind: alone && hit.wall.kind !== "wall" ? "slide" : "items", wall: hit.wall, at: { x: hit.wall.c[0], y: hit.wall.c[1] } };
    },
    edit(p) {
      const d = drag;
      if (d.kind === "slide") return { edit: slideOpening(walls, d.wall.id, "middle", p, { from: d.start }) };
      if (d.kind === "end") return { edit: slideOpening(walls, d.wall.id, d.i ? "end" : "start", p) };
      if (d.kind === "corner") {
        const meet = (w) => [0, 2].some((i) => Math.hypot(w.c[i] - d.at.x, w.c[i + 1] - d.at.y) <= 2);
        const o = d.i ? 0 : 2, q = snapPoint(walls.filter((w) => !meet(w)), p, { reach: reach(), from: { x: d.wall.c[o], y: d.wall.c[o + 1] }, off: p.alt });
        return { edit: moveCorner(walls, d.at, q), q };
      }
      const want = { x: d.at.x + p.x - d.start.x, y: d.at.y + p.y - d.start.y };
      if (d.thing && !sel.walls.size) { const at = p.alt ? want : board.snap(want, d.thing); return { edit: null, dx: at.x - d.at.x, dy: at.y - d.at.y }; }
      const q = snapPoint(walls.filter((w) => !sel.walls.has(w.id)), want, { reach: reach(), off: p.alt || !(d.wall || d.area) });
      return { edit: sel.walls.size ? moveWalls(walls, sel.walls, q.x - d.at.x, q.y - d.at.y) : null, q: d.wall || d.area ? q : null, dx: q.x - d.at.x, dy: q.y - d.at.y };
    },
    move(p) {
      if (!drag) {
        if (bendAt(p)) { const { area, i } = bendAt(p), q = outlineOf(area.shapes[0])[i]; return live([{ t: "node", x: q.x, y: q.y, color: colors.on, s: 13 }]); }
        const c = cornerAt(p), l = lightAt(p), t = !c && !l && thingAt(things, p), w = !c && !l && !t && wallAt(walls, p, reach());
        return live(l ? [{ t: "dot", x: l.x, y: l.y, s: 12, color: colors.on, off: l.hidden }] : c ? [{ t: "node", x: c.x, y: c.y, color: colors.on, s: 13 }] : t ? [frame(t)] : w ? [{ t: "line", c: w.wall.c, color: colors.on, w: 6 }] : []);
      }
      if (!drag.moved) return null;
      if (drag.kind === "box") return live([{ t: "box", c: [drag.start.x, drag.start.y, p.x, p.y], color: colors.on }]);
      if (drag.kind === "rim") { const l = drag.light; return live(rings(l, { ...l.config, [drag.key]: this.feet(p) })); }
      if (drag.kind === "bend") { const q = snapPoint(walls, p, { reach: reach(), off: p.alt }), s = bendShape(drag.area.shapes[0], drag.i, q); return show(null, [...areaShapes({ ...drag.area, outlines: [outlineOf(s)] }, { on: true }), ...guides(q)], [drag.area.id]); }
      const e = this.edit(p), held = drag.kind === "items" ? areas.filter((a) => sel.regions.has(a.id)) : [], stand = drag.kind === "items" ? things.filter((t) => sel.things.has(t.id)) : [];
      if (stand.length === 1) board.stamp({ ...stand[0], x: stand[0].x + e.dx, y: stand[0].y + e.dy });
      return show(e.edit, [...(e.q ? guides(e.q) : []), ...(drag.kind === "items" ? lights.filter((l) => sel.lights.has(l.id)).map((l) => ({ t: "dot", x: l.x + e.dx, y: l.y + e.dy, s: 11, color: colors.on })) : []), ...held.flatMap((a) => areaShapes(shifted(a, e.dx, e.dy), { on: true, tag: tag(a) })), ...stand.map((t) => frame({ ...t, x: t.x + e.dx, y: t.y + e.dy }))], [...held, ...stand].map((a) => a.id));
    },
    feet: (p) => Math.max(1, Math.round(Math.hypot(drag.light.x - p.x, drag.light.y - p.y) / board.unit())),
    up(p) {
      if (!drag.moved) { if (drag.kind === "box") { const a = areaAt(areas, p); if (a || !p.shift) select(a ? { regions: [a.id] } : null, p.shift); } return; }
      if (drag.kind === "box") {
        const [x1, x2] = [drag.start.x, p.x].sort((a, b) => a - b), [y1, y2] = [drag.start.y, p.y].sort((a, b) => a - b);
        const within = (x, y) => x >= x1 && x <= x2 && y >= y1 && y <= y2;
        select({ walls: walls.filter((w) => within((w.c[0] + w.c[2]) / 2, (w.c[1] + w.c[3]) / 2)).map((w) => w.id), lights: lights.filter((l) => within(l.x, l.y)).map((l) => l.id), regions: areas.filter((a) => a.outlines.flat().every((q) => within(q.x, q.y))).map((a) => a.id), things: things.filter((t) => within(t.x, t.y)).map((t) => t.id) }, p.shift);
        return;
      }
      if (drag.kind === "bend") { const { area, i } = drag, q = snapPoint(walls, p, { reach: reach(), off: p.alt }); act(() => planUpdate(scene()._source, { regions: [{ _id: area.id, shapes: [bendShape(area.shapes[0], i, q)] }] })); return; }
      if (drag.kind === "rim") {
        const { light: l, key } = drag, v = this.feet(p), c = { ...l.config, [key]: v };
        if (key === "bright") c.dim = Math.max(c.dim, v); else c.bright = Math.min(c.bright, v);
        act(() => planUpdate(scene()._source, { lights: [{ _id: l.id, config: c }] }));
        return;
      }
      const e = this.edit(p), moved = drag.kind === "items" && (sel.lights.size || sel.regions.size || sel.things.size) && (e.dx || e.dy);
      if (!moved) { if (e.edit) act(() => ({ edit: e.edit, from: drag0(e) })); return; }
      const ids = [...sel.lights], held = [...sel.regions], stand = things.filter((t) => sel.things.has(t.id)).map((t) => ({ ...t, x: t.x + e.dx, y: t.y + e.dy }));
      act(() => join(stand.length ? planThings(scene()._source, stand) : null, join(e.edit && planWalls(scene()._source, e.edit, { newId, mapId: mapId(), level: level() }), planUpdate(scene()._source, { lights: lights.filter((l) => ids.includes(l.id)).map((l) => ({ _id: l.id, x: Math.round(l.x + e.dx), y: Math.round(l.y + e.dy) })), regions: areas.filter((a) => held.includes(a.id)).map((a) => ({ _id: a.id, shapes: a.shapes.map((s) => moveShape(s, e.dx, e.dy)) })) }))));
    },
    double(p) {
      const hit = wallAt(walls, p, reach());
      if (hit) act(() => ({ edit: splitWall(walls, hit.wall.id, p), from: hit.wall.id }));
    }
  };
  const drag0 = (e) => e.edit.update[0]?.id ?? null;
  const join = (a, b) => (a ? { steps: [...a.steps, ...b.steps], back: [...b.back, ...a.back] } : b);

  // Wall --------------------------------------------------------------------------------------------------------------
  const WALL = {
    at: (p) => snapPoint(walls, p, { reach: reach(), from: chain, off: p.alt }),
    line: (q) => ({ t: "line", c: [chain.x, chain.y, q.x, q.y], color: colors.wall, w: 6 }),
    down(p) {
      const q = this.at(p);
      if (!chain) { chain = { x: q.x, y: q.y, fresh: true }; live(guides(q)); return { kind: "wall" }; }
      this.place(q);
      return { kind: "wall" };
    },
    /** Over a door or window it paints them back to wall; anywhere else it builds. */
    place(q) {
      const a = { ...chain }, b = { x: q.x, y: q.y };
      if (Math.hypot(a.x - b.x, a.y - b.y) < 3) { chain = null; live(); return; }
      act(() => {
        const o = { look: look("wall"), reach: 3, min: 1 }, on = paintPreview(walls, a, b, o);
        if (on && Math.hypot(on[2] - on[0], on[3] - on[1]) > 0.97 * Math.hypot(a.x - b.x, a.y - b.y)) return { edit: paint(walls, a, b, o), from: wallAt(walls, a, 3)?.wall.id };
        return { edit: { ...NONE, create: [{ ...look("wall"), c: [a.x, a.y, b.x, b.y] }] } };
      });
      chain = q.kind === "end" || q.kind === "line" ? null : b;
      if (!chain) live();
    },
    move(p) { const q = this.at(p); live([...(chain ? [this.line(q)] : []), ...guides(q)]); },
    up(p) {
      // Press, drag, let go: one wall, and the tool is free again.
      if (chain?.fresh && drag.moved) { this.place(this.at(p)); chain = null; live(); }
      if (chain) chain.fresh = false;
    },
    double() { chain = null; live(); }
  };

  // Door and window ---------------------------------------------------------------------------------------------------
  const OPENING = {
    o: () => ({ look: look(tool), reach: reach() * 1.4, min: usual() / 5, usual: usual() }),
    /** In a gap there is no wall to paint: the door is drawn from corner to corner. */
    free(a, p) { const s = { reach: reach(), off: p.alt }, q = snapPoint(walls, a, s); const r = snapPoint(walls, p, { ...s, from: q }); return Math.hypot(q.x - r.x, q.y - r.y) >= usual() / 5 ? [q.x, q.y, r.x, r.y] : null; },
    /** Does the stroke itself run along a wall? (Before it is widened to a usual door.) */
    spans(a, p) { const on = paintPreview(walls, a, p, { reach: this.o().reach, min: 0 }); return on && Math.hypot(on[2] - on[0], on[3] - on[1]) > 0.8 * Math.hypot(a.x - p.x, a.y - p.y); },
    down: () => ({ kind: "paint" }),
    move(p) {
      const a = drag?.start ?? p, on = paintPreview(walls, a, p, this.o());
      const c = this.spans(a, p) || !drag?.moved ? on : this.free(a, p);
      live(c ? [{ t: "line", c, color: colors[tool], w: 9 }, { t: "node", x: c[0], y: c[1], color: colors.on }, { t: "node", x: c[2], y: c[3], color: colors.on }] : []);
    },
    up(p) {
      const a = drag.start, o = this.o(), kind = tool, hit = wallAt(walls, a, o.reach);
      if (!drag.moved && hit?.wall.kind === kind) { select({ walls: [hit.wall.id] }); return; }
      const on = paintPreview(walls, a, p, o), pick = (plan) => { sel = { ...none(), walls: new Set(plan.ids) }; };
      if (this.spans(a, p) || (!drag.moved && on)) act(() => ({ edit: paint(walls, a, p, o), from: hit?.wall.id }), pick);
      else if (drag.moved) { const c = this.free(a, p); if (c) act(() => ({ edit: { ...NONE, create: [{ ...look(kind), c }] } }), pick); }
      live();
    }
  };

  // Light -------------------------------------------------------------------------------------------------------------
  const LIGHT = {
    size: (p) => (drag?.moved ? Math.max(0.1, Math.hypot(drag.start.x - p.x, drag.start.y - p.y) / board.unit() / LIGHTS[preset].dim) : 1),
    down(p) { const l = lightAt(p); if (l) { tools.set("select"); return SELECT.down(p); } return { kind: "light" }; },
    move(p) { const at = drag?.start ?? p, k = this.size(p), c = LIGHTS[preset]; live([...rings(at, { bright: c.bright * k, dim: c.dim * k }), { t: "dot", x: at.x, y: at.y, s: 9, color: colors.light }]); },
    up(p) {
      const { x, y } = drag.start, scale = this.size(p), elevation = scene().levels.get(level())?.elevation.bottom;
      act(() => planLight({ x, y, preset, scale, elevation: Number.isFinite(elevation) ? elevation : 0 }, { newId, mapId: mapId(), level: level() }), (plan) => { sel = { ...none(), lights: new Set(plan.ids) }; });
    }
  };

  // Areas -------------------------------------------------------------------------------------------------------------
  const AREA = createAreaTool({
    colors, scene, level, newId, name, reach, usual, live, act, warn, areas: () => areas, kind: () => AREA_TOOLS[tool] ?? zone,
    snap: (p, from) => snapPoint(walls, p, { reach: reach(), from: from ?? null, off: p.alt }), pick: (ids) => { sel = { ...none(), regions: new Set(ids) }; if (!waiting) { base(); onSelect(); } }
  });
  const PLACE = createPlaceTool({ env, board, scene, level, newId, act, onChange: () => onPlace() });
  // Nothing in hand: a click on something standing there picks it.
  const PUT = { ...PLACE, down(p) { if (PLACE.armed) return PLACE.down(p); if (!thingAt(things, p)) return null; tools.set("select"); return SELECT.down(p); } };
  const NOW = { place: PUT, select: SELECT, wall: WALL, door: OPENING, window: OPENING, light: LIGHT, stairs: AREA, fall: AREA, blocked: AREA, zone: AREA, trap: AREA };
  const cancel = () => { drag = null; board.stamp(null); base(); live(); };
  const tools = {
    get tool() { return tool; }, get preset() { return preset; }, get selection() { return { walls: walls.filter((w) => sel.walls.has(w.id)), lights: lights.filter((l) => sel.lights.has(l.id)), regions: areas.filter((a) => sel.regions.has(a.id)), things: chosen() }; },
    place: PLACE, size: (dir) => nudge("size", dir), turn: (dir) => nudge("turn", dir),
    /** Switches of the card: hidden, pinned. */
    things: (change) => { const list = chosen().map((t) => ({ ...t, ...change(t) })); return act(() => planThings(scene()._source, list)); },
    level, get zone() { return zone; }, pickZone(id) { zone = id; }, pick: (ids) => select({ regions: ids }), act,
    pickPreset(id) { preset = id; },
    set(id) { if (id === tool) return; AREA.cancel(); PLACE.drop(); board.stamp(null); tool = id; chain = null; drag = null; if (id !== "select") select(null); live(); onTool(id); },
    refresh() { if (!waiting) refresh(); },
    /** Another floor: nothing carries over. */
    reset() { AREA.cancel(); draft.clear(); board.stamp(null); chain = null; drag = null; sel = none(); refresh(); live(); },
    /** Escape: the drag, then the chain, then the selection, then the tool. */
    escape() { if (drag) cancel(); else if (chain) { chain = null; live(); } else if (AREA.cancel()) live(); else if (PLACE.drop()) live(); else if (KINDS.some((k) => sel[k].size)) select(null); else tools.set("select"); },
    finish: () => AREA.finish(),
    remove() { if (!KINDS.some((k) => sel[k].size)) return; const gone = Object.fromEntries(KINDS.map((k) => [k, [...sel[k]]])), stand = things.filter((t) => sel.things.has(t.id)); act(() => join(stand.length ? planEraseThings(scene()._source, stand) : null, planErase(scene()._source, gone))); },
    update: (changes) => act(() => planUpdate(scene()._source, changes)),
    join: () => act(() => ({ edit: joinGaps(walls, usual() / 6) })),
    /** Sliders of the card: the light's rings while they move. */
    preview(config) { live(tools.selection.lights.flatMap((l) => rings(l, { ...l.config, ...config }))); },
    idle: () => tail,
    down(p) {
      const twice = before && p.at - before.at < DOUBLE && !far(p, before);
      before = twice ? null : p;
      if (twice && NOW[tool].double) { drag = null; NOW[tool].double(p); return; }
      const d = NOW[tool].down(p);
      drag = d && { ...d, start: p, moved: false };
    },
    move(p) { over = p; if (drag && !drag.moved && far(p, drag.start)) drag.moved = true; NOW[tool].move(p, drag); },
    up(p) { if (!drag) return; if (far(p, drag.start)) drag.moved = true; NOW[tool].up(p, drag); if (tool !== "place") board.stamp(null); const again = waiting; drag = null; if (!again) { base(); if (!chain && !AREA.busy) live(); } },
    leave() { PLACE.leave(); if (over && !drag) { over = null; if (!chain && !AREA.busy) live(); } },
    cancel
  };
  board.start({ down: (p) => tools.down({ ...p, at: Date.now() }), move: tools.move, up: tools.up, leave: tools.leave, cancel });
  return tools;
}
