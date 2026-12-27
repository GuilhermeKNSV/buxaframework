import { AREA_COLORS } from "../scene/areas.mjs";
import { ZONE_VERSION } from "../scene/zones.mjs";
import { inside, outlineOf } from "./areas.mjs";
import { mapFlag, readMapFlag, readMaps } from "./build.mjs";

/**
 * Trapdoors (plan decision 6). The region says where one is and whether it is open; everything else follows from it: the hole in
 * the floor's picture, the lid made of the piece that was cut out, and the hole in the native surface while it is open. `planFit`
 * compares the three with the regions and changes only what differs, so moving, deleting, undoing and importing again all end
 * right. An open one is also a fall (core/scene/zones `level`), so tokens drop through it like through any other. Pure.
 */
const FLAG = "buxaframework";
const copy = (v) => structuredClone(v);
const flat = (pts) => pts.flatMap((p) => [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100]);
export const isTrap = (d) => readMapFlag(d)?.kind === "trapdoor";
const FALL = Object.freeze({ schemaVersion: ZONE_VERSION, to: "", type: "instant", text: "", button: "", fade: false, level: "below" });

/** [{ id, level, points, open, all }] all: may players open it */
export const trapsOf = (source) => (source.regions ?? []).filter(isTrap).flatMap((d) => {
  const f = readMapFlag(d), pts = outlineOf(d.shapes?.[0]);
  return pts ? [{ id: d._id, level: d.levels[0], points: flat(pts), open: f.state === "open", all: f.who !== "gm" }] : [];
});

/** Where a tile's picture lies: Foundry's own tiles hang on their middle, imported ones on their corner. */
export const lying = (t) => ({ x: t.x - (t.texture?.anchorX ?? 0) * t.width, y: t.y - (t.texture?.anchorY ?? 0) * t.height });
/** A turned or mirrored picture (only by hand) is not cut. */
const cuttable = (t) => Boolean(t.texture?.src) && !t.rotation && !((t.texture.scaleX ?? 1) < 0) && !((t.texture.scaleY ?? 1) < 0);
const picturesOn = (source, level) => (source.tiles ?? []).filter((t) => { const f = readMapFlag(t); return f?.kind === "picture" && f.levelId === level && cuttable(t); }).map((t) => ({ ...t, ...lying(t) }));
const box = (points) => {
  const xs = points.filter((_, i) => !(i % 2)), ys = points.filter((_, i) => i % 2), x = Math.floor(Math.min(...xs)) - 2, y = Math.floor(Math.min(...ys)) - 2;
  return { x, y, width: Math.ceil(Math.max(...xs)) + 2 - x, height: Math.ceil(Math.max(...ys)) + 2 - y };
};
const meet = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Why no trapdoor can be made there, or null. below: the level it would open to. */
export function trapStop(source, level, shape, below) {
  if (!below) return "NothingBelow";
  const b = box(flat(outlineOf(shape)));
  return picturesOn(source, level).some((t) => meet(b, t)) ? null : "NoPicture";
}

export function planTrap(source, shape, { name, level, newId }) {
  const id = newId(), mapId = readMaps(source).find((m) => m.levels.includes(level))?.id ?? null;
  const data = [{
    _id: id, name, color: AREA_COLORS.fall, levels: [level], elevation: { bottom: null, top: null }, shapes: [copy(shape)], behaviors: [],
    flags: mapFlag("trapdoor", { mapId, levelId: level, source: "hand", who: "all" })
  }];
  return { ids: [id], steps: [{ ops: [{ action: "create", documentName: "Region", data }] }], back: [{ ops: [{ action: "delete", documentName: "Region", ids: [id] }] }] };
}

/** change: { open?, all? } */
export function planTrapSet(source, id, change) {
  const d = source.regions.find((r) => r._id === id), f = readMapFlag(d), go = { mapping: {} }, was = { mapping: {} };
  if (change.all !== undefined) { go.mapping.who = change.all ? "all" : "gm"; was.mapping.who = f.who ?? "all"; }
  if (change.open !== undefined) {
    go.mapping.state = change.open ? "open" : "intact"; was.mapping.state = f.state;
    go.zone = change.open ? copy(FALL) : null; was.zone = copy(d.flags[FLAG].zone ?? null);
  }
  const step = (flags) => [{ ops: [{ action: "update", documentName: "Region", updates: [{ _id: id, flags: { [FLAG]: flags } }] }] }];
  return { steps: step(go), back: step(was) };
}

const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const merge = (a, b) => { const out = { ...a }; for (const [k, v] of Object.entries(b)) out[k] = plain(v) && plain(out[k]) ? merge(out[k], v) : v; return out; };
/** Regions and tiles as they will be after a plan's steps. */
export function after(source, steps) {
  const out = { ...source, regions: [...(source.regions ?? [])], tiles: [...(source.tiles ?? [])] };
  for (const o of steps.flatMap((s) => s.ops ?? [])) {
    const k = { Region: "regions", Tile: "tiles" }[o.documentName];
    if (!k) continue;
    if (o.action === "create") out[k].push(...o.data);
    else if (o.action === "delete") out[k] = out[k].filter((d) => !o.ids.includes(d._id));
    else { const of = new Map(o.updates.map((u) => [u._id, u])); out[k] = out[k].map((d) => (of.has(d._id) ? merge(d, of.get(d._id)) : d)); }
  }
  return out;
}

/**
 * cut: { hole({ src, tile, holes }), lid({ tiles: [{ src, x, y, width, height }], points, box }) } → stored picture path
 * → { steps, back } or null when all is as it should be. Nothing is cut when a trapdoor only opens or closes.
 */
export async function planFit(source, { cut, newId }) {
  const traps = trapsOf(source), tiles = { create: [], update: [], was: [], remove: [] }, regions = { update: [], was: [] };
  const lids = (source.tiles ?? []).filter((t) => readMapFlag(t)?.kind === "lid"), used = new Set();
  const flags = (mapping) => ({ [FLAG]: { mapping } });
  for (const t of source.tiles ?? []) {
    const f = readMapFlag(t);
    if (f?.kind !== "picture" || !cuttable(t)) continue;
    const holes = traps.filter((h) => h.level === f.levelId && meet(box(h.points), { ...t, ...lying(t) })).map((h) => h.points).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (JSON.stringify(holes) === JSON.stringify(f.cut?.holes ?? [])) continue;
    const src = f.cut?.src ?? t.texture.src, tile = { ...lying(t), width: t.width, height: t.height };
    tiles.update.push({ _id: t._id, texture: { src: holes.length ? await cut.hole({ src, tile, holes }) : src }, flags: flags({ cut: holes.length ? { src, holes } : null }) });
    tiles.was.push({ _id: t._id, texture: { src: t.texture.src }, flags: flags({ cut: copy(f.cut ?? null) }) });
  }
  for (const h of traps) {
    const b = box(h.points), under = picturesOn(source, h.level).filter((t) => meet(b, t)), lid = lids.find((t) => readMapFlag(t).trap === h.id && !used.has(t._id));
    if (!under.length) continue;
    const from = under.map((t) => ({ src: readMapFlag(t).cut?.src ?? t.texture.src, x: t.x, y: t.y, width: t.width, height: t.height }));
    const key = JSON.stringify([h.points, from.map((t) => t.src)]), alpha = h.open ? 0 : 1, f = readMapFlag(lid);
    if (lid) used.add(lid._id);
    if (lid && f.key === key) {
      if (lid.alpha !== alpha) { tiles.update.push({ _id: lid._id, alpha }); tiles.was.push({ _id: lid._id, alpha: lid.alpha }); }
      continue;
    }
    const src = await cut.lid({ tiles: from, points: h.points, box: b });
    if (lid) {
      tiles.update.push({ _id: lid._id, ...b, alpha, texture: { src }, flags: flags({ key }) });
      tiles.was.push({ _id: lid._id, x: lid.x, y: lid.y, width: lid.width, height: lid.height, alpha: lid.alpha, texture: { src: lid.texture.src }, flags: flags({ key: f.key }) });
    } else {
      tiles.create.push({
        _id: newId(), name: source.regions.find((r) => r._id === h.id).name, ...b, alpha, texture: { ...copy(under[0].texture), src, anchorX: 0, anchorY: 0 }, elevation: under[0].elevation, levels: [...under[0].levels], locked: true,
        sort: Math.max(...picturesOn(source, h.level).map((t) => t.sort ?? 0)) + 1, flags: mapFlag("lid", { mapId: readMapFlag(under[0]).mapId, levelId: h.level, source: "hand", trap: h.id, key })
      });
    }
  }
  tiles.remove = lids.filter((t) => !used.has(t._id));
  for (const d of source.regions ?? []) {
    const f = readMapFlag(d);
    if (f?.kind !== "surface") continue;
    // The holes of open trapdoors are the last shapes, counted in the flag.
    const n = f.traps ?? 0, own = d.shapes.slice(0, d.shapes.length - n);
    const open = traps.filter((h) => h.open && h.level === f.levelId).map((h) => h.points);
    if (JSON.stringify(open) === JSON.stringify(n ? d.shapes.slice(-n).map((s) => s.points) : [])) continue;
    regions.update.push({ _id: d._id, shapes: [...copy(own), ...open.map((points) => ({ type: "polygon", points, hole: true }))], flags: flags({ traps: open.length }) });
    regions.was.push({ _id: d._id, shapes: copy(d.shapes), flags: flags({ traps: n }) });
  }
  const ops = (...list) => list.filter((o) => (o.data ?? o.updates ?? o.ids).length);
  const go = ops({ action: "delete", documentName: "Tile", ids: tiles.remove.map((t) => t._id) }, { action: "create", documentName: "Tile", data: tiles.create }, { action: "update", documentName: "Tile", updates: tiles.update }, { action: "update", documentName: "Region", updates: regions.update });
  if (!go.length) return null;
  const back = ops({ action: "update", documentName: "Region", updates: regions.was }, { action: "update", documentName: "Tile", updates: tiles.was }, { action: "delete", documentName: "Tile", ids: tiles.create.map((t) => t._id) }, { action: "create", documentName: "Tile", data: tiles.remove.map(copy) });
  return { steps: [{ ops: go }], back: [{ ops: back }] };
}

/** Two plans as one: in one batch when both are a single step. */
export function joinPlans(a, b) {
  if (!b) return a;
  const one = (x, y) => (x.length === 1 && x[0].ops && y.length === 1 && y[0].ops && !x[0].map && !y[0].map ? [{ ops: [...x[0].ops, ...y[0].ops] }] : [...x, ...y]);
  return { ...a, steps: one(a.steps, b.steps), back: one(b.back, a.back) };
}
/** Does a scene need fitting at all? Most have no trapdoor. */
export const hasTraps = (source) => (source.regions ?? []).some(isTrap) || (source.tiles ?? []).some((t) => { const f = readMapFlag(t); return f?.kind === "lid" || f?.cut; }) || (source.regions ?? []).some((d) => readMapFlag(d)?.traps);
export const trapAt = (traps, p) => traps.find((t) => inside(Array.from({ length: t.points.length / 2 }, (_, i) => ({ x: t.points[i * 2], y: t.points[i * 2 + 1] })), p)) ?? null;
