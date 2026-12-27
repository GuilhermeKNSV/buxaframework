import { AREA_COLORS, areaFlag, kindOfRegion } from "../scene/areas.mjs";
import { readZone, ZONE_VERSION } from "../scene/zones.mjs";
import { mapFlag, readMapFlag, readMaps, stairsPair } from "./build.mjs";
import { planRemove } from "./objects.mjs";

/**
 * Areas of one floor in the editor: stairs, falls, blocked areas and the zones of the Zones page. All are Foundry Regions with
 * the flags core/scene reads, so the page and the editor show the same things. Pure, same shape of plans as objects.mjs.
 * Stairs are two linked teleport zones, one on each floor: where the other end stands is the exact spot a token arrives.
 */
const FLAG = "buxaframework";
const copy = (v) => structuredClone(v);
const near = (v) => Math.round(v * 100) / 100;
const zoneOf = (d) => readZone(d?.flags?.[FLAG]?.zone);
const isStairs = (d) => readMapFlag(d)?.kind === "stairs";

// Shapes --------------------------------------------------------------------------------------------------------------
const turn = (x, y, deg) => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return { x: x * c - y * s, y: x * s + y * c }; };
/** A region shape as corner points, or null for shapes the editor leaves alone. */
export function outlineOf(s) {
  if (s?.type === "polygon") return Array.from({ length: Math.floor(s.points.length / 2) }, (_, i) => ({ x: s.points[i * 2], y: s.points[i * 2 + 1] }));
  if (s?.type === "rectangle") return [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => { const p = turn((u - (s.anchorX ?? 0)) * s.width, (v - (s.anchorY ?? 0)) * s.height, s.rotation ?? 0); return { x: s.x + p.x, y: s.y + p.y }; });
  const [a, b] = s?.type === "circle" ? [s.radius, s.radius] : s?.type === "ellipse" ? [s.radiusX, s.radiusY] : [];
  if (!a) return null;
  return Array.from({ length: 32 }, (_, i) => { const p = turn(a * Math.cos((i * Math.PI) / 16), b * Math.sin((i * Math.PI) / 16), s.rotation ?? 0); return { x: s.x + p.x, y: s.y + p.y }; });
}
export const moveShape = (s, dx, dy) => (s.type === "polygon"
  ? { ...copy(s), points: s.points.map((v, i) => near(v + (i % 2 ? dy : dx))), ...(s.origin ? { origin: { ...s.origin, x: s.origin.x + dx, y: s.origin.y + dy } } : {}) }
  : { ...copy(s), x: near(s.x + dx), y: near(s.y + dy) });
/** Corner i of a rectangle or outline taken to p; a rectangle keeps its turn and the corner across. */
export function bendShape(s, i, p) {
  if (s.type === "polygon") return { ...copy(s), points: s.points.map((v, k) => (Math.floor(k / 2) === i ? near(k % 2 ? p.y : p.x) : v)) };
  const o = outlineOf(s)[(i + 2) % 4], d = turn(p.x - o.x, p.y - o.y, -(s.rotation ?? 0)), at = turn(Math.min(0, d.x), Math.min(0, d.y), s.rotation ?? 0);
  return { ...copy(s), x: near(o.x + at.x), y: near(o.y + at.y), width: near(Math.max(4, Math.abs(d.x))), height: near(Math.max(4, Math.abs(d.y))), anchorX: 0, anchorY: 0 };
}
export const bendable = (s) => s?.type === "polygon" || s?.type === "rectangle";
export const rect = (a, b) => ({ type: "rectangle", x: near(Math.min(a.x, b.x)), y: near(Math.min(a.y, b.y)), width: near(Math.abs(a.x - b.x)), height: near(Math.abs(a.y - b.y)), rotation: 0, hole: false });
export const polygon = (pts) => ({ type: "polygon", points: pts.flatMap((p) => [near(p.x), near(p.y)]), hole: false });

export function inside(pts, p) {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
    const a = pts[i], b = pts[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}
const size = (pts) => Math.abs(pts.reduce((n, a, i) => { const b = pts[(i + 1) % pts.length]; return n + a.x * b.y - b.x * a.y; }, 0)) / 2;
export const middle = (pts) => { const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y); return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }; };

/** [{ id, name, kind, zone, shapes, outlines, size, other }]; other: the level and region a pair of stairs leads to. */
export function areasOf(source, level) {
  const all = source.regions ?? [], out = [];
  for (const d of all) {
    if (d.levels?.length && !d.levels.includes(level)) continue;
    const f = readMapFlag(d), base = f?.kind === "trapdoor" ? "trapdoor" : kindOfRegion(d.flags?.[FLAG]), kind = isStairs(d) && base === "teleport" ? "stairs" : base;
    const outlines = (d.shapes ?? []).filter((s) => !s.hole).map(outlineOf).filter(Boolean);
    if (!kind || !outlines.length) continue;
    const zone = zoneOf(d), twin = kind === "stairs" ? all.find((r) => r._id === zone.to) : null;
    out.push({ id: d._id, name: d.name, kind, zone, shapes: d.shapes, outlines, size: outlines.reduce((n, o) => n + size(o), 0), other: twin ? { id: twin._id, level: twin.levels[0] } : null, ...(kind === "trapdoor" ? { open: f.state === "open", all: f.who !== "gm" } : {}) });
  }
  return out;
}
/** The smallest area under a point, so one inside another can be picked. */
export const areaAt = (areas, p) => areas.filter((a) => a.outlines.some((o) => inside(o, p))).sort((a, b) => a.size - b.size)[0] ?? null;

// Where things lead ---------------------------------------------------------------------------------------------------
const levelOf = (source, id) => (source.levels ?? []).find((l) => l._id === id);
const mapOf = (source, level) => readMaps(source).find((m) => m.levels.includes(level)) ?? null;
const floorOf = (l) => (Number.isFinite(l?.elevation?.bottom) ? l.elevation.bottom : 0);
/** The floors of the map a level is in, lowest first. */
function mates(source, level) {
  const m = mapOf(source, level);
  return { map: m, list: (source.levels ?? []).filter((l) => !m || m.levels.includes(l._id)).sort((a, b) => floorOf(a) - floorOf(b)) };
}
/** Where a fall ends: the floor asked for, or the one right below. → level id | null */
export function fallLevel(source, level, wanted = "below") {
  if (wanted !== "below" && wanted !== level && levelOf(source, wanted)) return wanted;
  const { list } = mates(source, level);
  return list[list.findIndex((l) => l._id === level) - 1]?._id ?? null;
}
/** Where new stairs lead: one floor up, from the top floor one down, and in a map of one floor to another map. */
export function stairsLevel(source, level) {
  const { map, list } = mates(source, level), i = list.findIndex((l) => l._id === level);
  const up = list[i + 1];
  if (up && up._id !== map?.ceiling) return up._id;
  return list[i - 1]?._id ?? readMaps(source).find((m) => m.id !== map?.id)?.ground ?? up?._id ?? null;
}

// Plans ---------------------------------------------------------------------------------------------------------------
const step = (...ops) => [{ ops: ops.filter((o) => (o.data ?? o.updates ?? o.ids).length) }];
const make = (data) => ({ ids: [data[0]._id], steps: step({ action: "create", documentName: "Region", data }), back: step({ action: "delete", documentName: "Region", ids: data.map((d) => d._id) }) });
const link = (to, more = {}) => ({ schemaVersion: ZONE_VERSION, to, type: "instant", text: "", button: "", fade: false, ...more });
const region = (name, kind, level, shape, flags) => ({ name, color: AREA_COLORS[kind], levels: [level], elevation: { bottom: null, top: null }, shapes: [copy(shape)], behaviors: [], flags: { [FLAG]: flags } });
const between = (source, a, b) => `${levelOf(source, a)?.name ?? ""} ↔ ${levelOf(source, b)?.name ?? ""}`;
const mapping = (kind, source, level, extra) => mapFlag(kind, { mapId: mapOf(source, level)?.id ?? null, levelId: level, source: "hand", ...extra })[FLAG];

export function planStairs(source, shape, { level, to, newId }) {
  return make(stairsPair({ name: between(source, level, to), shape, a: level, b: to, ids: [newId(), newId()], flagsOf: (l) => mapping("stairs", source, l) }));
}
/** kind: "fall" or one of core/scene/areas AREA_KINDS */
export function planArea(source, shape, { kind, name, level, newId }) {
  const flags = kind === "fall" ? { zone: link("", { level: "below" }) } : { area: areaFlag(kind) };
  return make([{ _id: newId(), ...region(name, kind, level, shape, { ...flags, ...mapping("area", source, level) }) }]);
}

const KEYS = ["zone", "area", "mapping"];
/** updates: [{ _id, name?, color?, levels?, flags: { zone?, area?, mapping? } }]; a flag that was not there becomes null again. */
function planSet(source, updates) {
  const of = new Map((source.regions ?? []).map((d) => [d._id, d]));
  const flat = ({ flags, ...u }) => ({ ...copy(u), ...(flags ? { flags: { [FLAG]: copy(flags) } } : {}) });
  const was = ({ flags, ...u }) => {
    const d = of.get(u._id);
    return flat({ ...Object.fromEntries(Object.keys(u).map((k) => [k, d[k]])), ...(flags ? { flags: Object.fromEntries(Object.keys(flags).map((k) => [k, d.flags?.[FLAG]?.[k] ?? null])) } : {}) });
  };
  return { steps: step({ action: "update", documentName: "Region", updates: updates.map(flat) }), back: step({ action: "update", documentName: "Region", updates: updates.map(was) }) };
}

/** A setting of stairs or a fall: { type, fade } goes for both ends, { text, button, level } for this one. */
export function planZone(source, id, change) {
  const all = source.regions ?? [], d = all.find((r) => r._id === id), z = zoneOf(d), both = Object.fromEntries(Object.entries(change).filter(([k]) => k === "type" || k === "fade"));
  const twin = isStairs(d) && Object.keys(both).length ? all.find((r) => r._id === z.to) : null, t = zoneOf(twin);
  const put = (r, zone) => ({ _id: r._id, flags: { zone: { schemaVersion: ZONE_VERSION, ...zone } } });
  return planSet(source, [put(d, { ...z, ...change }), ...(t ? [put(twin, { ...t, ...both })] : [])]);
}
/** The other end of stairs goes to another floor, at the same spot. */
export function planLead(source, id, to) {
  const d = source.regions.find((r) => r._id === id), twin = source.regions.find((r) => r._id === zoneOf(d).to), from = d.levels[0];
  const name = between(source, from, to), named = [between(source, from, twin.levels[0]), between(source, twin.levels[0], from)];
  const own = named.includes(d.name) ? { name } : {}, others = named.includes(twin.name) ? { name } : {};
  const u = [{ _id: twin._id, levels: [to], ...others, flags: { mapping: { ...readMapFlag(twin), mapId: mapOf(source, to)?.id ?? null, levelId: to } } }];
  return planSet(source, own.name ? [...u, { _id: id, ...own }] : u);
}

/** Stairs go with their other end; a zone that led to a removed one is left not linked. */
export function planErase(source, gone) {
  const all = source.regions ?? [], ids = new Set(gone.regions ?? []);
  for (const d of all) if (ids.has(d._id) && isStairs(d)) { const twin = all.find((r) => r._id === zoneOf(d)?.to); if (isStairs(twin)) ids.add(twin._id); }
  const free = all.filter((d) => !ids.has(d._id) && ids.has(zoneOf(d)?.to)).map((d) => ({ _id: d._id, flags: { zone: null, area: areaFlag("teleport") } }));
  const loose = planSet(source, free), out = planRemove(source, { ...gone, regions: [...ids] });
  return { steps: [{ ops: [...loose.steps[0].ops, ...out.steps[0].ops] }], back: [{ ops: [...out.back[0].ops, ...loose.back[0].ops] }] };
}

/** What changed on the regions since `before` (their source then) as a plan to undo, or null. */
export function planChanged(before, source) {
  const old = new Map(before.map((d) => [d._id, d])), updates = [];
  for (const d of source.regions ?? []) {
    const w = old.get(d._id);
    if (!w) continue;
    const u = Object.fromEntries(["name", "color"].filter((k) => d[k] !== w[k]).map((k) => [k, d[k]]));
    const flags = Object.fromEntries(KEYS.filter((k) => JSON.stringify(d.flags?.[FLAG]?.[k] ?? null) !== JSON.stringify(w.flags?.[FLAG]?.[k] ?? null)).map((k) => [k, d.flags?.[FLAG]?.[k] ?? null]));
    if (Object.keys(flags).length) u.flags = flags;
    if (Object.keys(u).length) updates.push({ _id: d._id, ...u });
  }
  return updates.length ? planSet({ regions: before }, updates) : null;
}

/** Stairs of an older import (one region that asks through Foundry's own dialog) become a pair. → plan | null */
export function planOldStairs(source, newId) {
  const old = (source.regions ?? []).filter((d) => isStairs(d) && !zoneOf(d) && d.levels?.length === 2 && (d.behaviors ?? []).some((b) => b.type === "changeLevel") && d.levels.every((l) => levelOf(source, l)));
  if (!old.length) return null;
  const data = old.flatMap((d) => {
    const { levelId: _l, ...f } = readMapFlag(d);
    return stairsPair({ name: d.name, shape: d.shapes[0], a: d.levels[0], b: d.levels[1], ids: [newId(), newId()], flagsOf: (level) => ({ mapping: { ...f, levelId: level } }) });
  });
  return { steps: step({ action: "delete", documentName: "Region", ids: old.map((d) => d._id) }, { action: "create", documentName: "Region", data }) };
}
