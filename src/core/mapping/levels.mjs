import { readZone } from "../scene/zones.mjs";
import { mapFlag, readMapFlag } from "./build.mjs";

/**
 * Floors of a map in the editor. Pure: a scene's source data in, an edit out.
 * edit: { steps: [step], back: [step] } · step: { ops: [{ action, documentName, data | updates | ids }] } (one all-or-nothing
 * write) | { map } (the scene's entry for this map). back undoes steps, in its own order. The planners work on a copy: Foundry
 * changes a scene's source in place, so what "back" remembers must not point into it.
 */
const HEIGHT = 10;
const fin = (v, or) => (Number.isFinite(v) ? v : or);
const NAMES = { tiles: "Tile", walls: "Wall", lights: "AmbientLight", sounds: "AmbientSound", regions: "Region", notes: "Note", drawings: "Drawing" };

/** The floors of a map, lowest first: [{ id, name, role, bottom, top, source }]. */
export function levelsOf(source, map) {
  return (source.levels ?? []).filter((l) => map.levels.includes(l._id)).map((l) => {
    const bottom = fin(l.elevation?.bottom, 0);
    return { id: l._id, name: l.name, bottom, top: fin(l.elevation?.top, bottom + HEIGHT), source: l, role: l._id === map.ground ? "ground" : l._id === map.ceiling ? "ceiling" : null };
  }).sort((a, b) => a.bottom - b.bottom).map((l, _i, all) => ({ ...l, role: l.role ?? (l.bottom < (all.find((x) => x.role === "ground")?.bottom ?? 0) ? "under" : "floor") }));
}

/** Decision 12: every floor sees what is below it, and only the roof above it. */
export function seen(level, levels) {
  const roof = level.role === "ground" || level.role === "floor" ? levels.filter((l) => l.role === "ceiling") : [];
  return [...levels.filter((l) => l.bottom < level.bottom), ...roof].map((l) => l.id);
}

const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

/**
 * Brings a map's pictures, surfaces, edges and level lists in line with `levels` (new heights and roles).
 * lift: { [levelId]: feet } things standing on that level go up with it.
 */
function align(source, map, levels, lift = {}) {
  const ids = levels.map((l) => l.id), low = Math.min(...levels.map((l) => l.bottom));
  const showing = (id) => levels.filter((l) => l.id === id || seen(l, levels).includes(id)).map((l) => l.id);
  const go = {}, back = {};
  const put = (name, d, next) => {
    const now = {}, was = {};
    for (const [k, v] of Object.entries(next)) {
      const old = d[k];
      if (Array.isArray(v) ? same(v, old ?? []) : JSON.stringify(v) === JSON.stringify(old)) continue;
      now[k] = v; was[k] = old;
    }
    if (!Object.keys(now).length) return;
    (go[name] ??= []).push({ _id: d._id, ...now });
    (back[name] ??= []).push({ _id: d._id, ...was });
  };
  for (const l of levels) {
    if (!l.source) continue;
    put("Level", l.source, { elevation: { bottom: l.bottom, top: l.top }, visibility: { levels: seen(l, levels) } });
  }
  for (const [name, documentName] of Object.entries(NAMES)) for (const d of source[name] ?? []) {
    const f = readMapFlag(d);
    if (f && f.mapId !== map.id) continue;
    const up = d.levels?.length === 1 ? lift[d.levels[0]] ?? 0 : lift[f?.levelId] ?? 0;
    if ((f?.kind === "picture" || f?.kind === "lid") && ids.includes(f.levelId)) put(documentName, d, { levels: showing(f.levelId), elevation: levels.find((l) => l.id === f.levelId).bottom });
    else if (f?.kind === "surface" && ids.includes(f.levelId)) put(documentName, d, { levels: ids, elevation: { ...d.elevation, bottom: low, top: levels.find((l) => l.id === f.levelId).bottom } });
    else if (f?.kind === "edge") put(documentName, d, { levels: ids });
    else if (up && typeof d.elevation === "number") put(documentName, d, { elevation: d.elevation + up });
    // Stairs up to a level that moved still reach it.
    else if (documentName === "Region" && d.levels?.some((id) => lift[id])) put(documentName, d, { elevation: { ...d.elevation, top: fin(d.elevation?.top, null) === null ? d.elevation?.top : d.elevation.top + Math.max(...d.levels.map((id) => lift[id] ?? 0)) } });
  }
  for (const t of source.tokens ?? []) if (lift[t.level]) put("Token", t, { elevation: fin(t.elevation, 0) + lift[t.level] });
  const ops = (set) => Object.entries(set).map(([documentName, updates]) => ({ action: "update", documentName, updates }));
  return { go: ops(go), back: ops(back) };
}

/**
 * where: "top" a floor under the roof (the roof moves up; a map without one gets one) · "under" a cellar below everything.
 * names: { floor(n), under(n), ceiling }
 */
export function planAddLevel(live, map, where, { newId, names }) {
  const source = structuredClone(live);
  const have = levelsOf(source, map);
  const ground = have.find((l) => l.role === "ground") ?? have[0];
  const color = ground.source.background?.color ?? "#000000";
  const make = (role, bottom, name) => ({ id: newId(), name, role, bottom, top: bottom + HEIGHT, source: null });
  const made = [], lift = {};
  if (where === "under") {
    const n = have.filter((l) => l.role === "under").length + 1;
    made.push(make("under", have[0].bottom - HEIGHT, names.under(n)));
  } else {
    const roof = have.find((l) => l.role === "ceiling");
    const top = have.filter((l) => l !== roof).at(-1);
    const floor = make("floor", top.top, names.floor(have.filter((l) => l.role === "floor").length + 2));
    made.push(floor);
    if (roof) {
      const up = Math.max(0, floor.top - roof.bottom);
      if (up) { lift[roof.id] = up; roof.bottom += up; roof.top += up; }
    } else made.push(make("ceiling", floor.top, names.ceiling));
  }
  const levels = [...have, ...made].sort((a, b) => a.bottom - b.bottom);
  const g = levels.findIndex((l) => l.role === "ground");
  const sort = Math.max(0, ...have.map((l) => l.source.sort ?? 0));
  const data = made.map((l, i) => ({
    _id: l.id, name: l.name, sort: sort + i + 1, elevation: { bottom: l.bottom, top: l.top }, visibility: { levels: [] }, background: { color, src: null },
    flags: mapFlag("level", { mapId: map.id, levelId: l.id, source: "hand", role: l.role, step: levels.indexOf(l) - g })
  }));
  const fit = align(source, map, levels, lift);
  // The new levels list others that may be new too, so their lists come after both exist.
  const sees = { action: "update", documentName: "Level", updates: made.map((l) => ({ _id: l.id, visibility: { levels: seen(l, levels) } })) };
  const lv = fit.go.find((o) => o.documentName === "Level");
  if (lv) lv.updates.push(...sees.updates); else fit.go.unshift(sees);
  // What was the lowest floor now has something under it: a floor nobody sees or hears through.
  const floored = (source.regions ?? []).some((d) => { const f = readMapFlag(d); return f?.kind === "surface" && f.levelId === have[0].id; });
  if (where === "under" && !floored) {
    fit.go.push({ action: "create", documentName: "Region", data: [{
      _id: newId(), name: `${have[0].name} (surface)`, color: "#46526f", levels: levels.map((l) => l.id), locked: true, visibility: 0, elevation: { bottom: levels[0].bottom, top: have[0].bottom },
      shapes: [{ type: "rectangle", x: 0, y: 0, width: map.width, height: map.height, rotation: 0, hole: false }],
      behaviors: [{ name: "Surface", type: "defineSurface", system: { placement: "top", light: true, move: false, sight: true, sound: true, occlusion: true, exposure: true, culling: false } }],
      flags: mapFlag("surface", { mapId: map.id, levelId: have[0].id, source: "hand" })
    }] });
  }
  const born = fit.go.filter((o) => o.action === "create").map((o) => ({ action: "delete", documentName: o.documentName, ids: o.data.map((d) => d._id) }));
  const next = { ...map, levels: [...map.levels, ...made.map((l) => l.id)], ceiling: map.ceiling ?? made.find((l) => l.role === "ceiling")?.id ?? null };
  return {
    level: made[0].id,
    steps: [{ ops: [{ action: "create", documentName: "Level", data }] }, { map: next }, { ops: fit.go }],
    back: [{ ops: [...born, ...fit.back] }, { map }, { ops: [{ action: "delete", documentName: "Level", ids: made.map((l) => l.id) }] }]
  };
}

/** Everything that is only on this floor goes with it. → edit, or { stop: "fixed" | "tokens", n } */
export function planDeleteLevel(live, map, id) {
  const source = structuredClone(live);
  const have = levelsOf(source, map);
  const gone = have.find((l) => l.id === id);
  if (!gone || gone.role === "ground" || gone.role === "ceiling") return { stop: "fixed" };
  const n = (source.tokens ?? []).filter((t) => t.level === id).length + Object.values(source.flags?.buxaframework?.loot?.items ?? {}).filter((r) => r.level === id).length;
  if (n) return { stop: "tokens", n };
  const rest = have.filter((l) => l.id !== id);
  const dead = {}, left = {};
  for (const name of Object.keys(NAMES)) {
    const own = (d) => { const f = readMapFlag(d); return (f?.levelId === id && f.kind !== "stairs") || (d.levels?.length === 1 && d.levels[0] === id) || (f?.kind === "stairs" && (d.levels.includes(id) || (source.regions ?? []).some((x) => x._id === readZone(d.flags?.buxaframework?.zone)?.to && x.levels.includes(id)))); };
    dead[name] = (source[name] ?? []).filter(own);
    left[name] = (source[name] ?? []).filter((d) => !own(d));
  }
  const fit = align({ ...source, ...left }, map, rest);
  // Hand-made things on several floors just lose this one.
  const loose = [], was = [];
  for (const [name, documentName] of Object.entries(NAMES)) {
    const done = new Set(fit.go.filter((o) => o.documentName === documentName).flatMap((o) => o.updates.filter((u) => u.levels).map((u) => u._id)));
    const hit = left[name].filter((d) => d.levels?.includes(id) && !done.has(d._id));
    if (!hit.length) continue;
    loose.push({ action: "update", documentName, updates: hit.map((d) => ({ _id: d._id, levels: d.levels.filter((x) => x !== id) })) });
    was.push({ action: "update", documentName, updates: hit.map((d) => ({ _id: d._id, levels: d.levels })) });
  }
  const list = Object.entries(dead).filter(([, l]) => l.length);
  return {
    steps: [
      { ops: [...list.map(([k, l]) => ({ action: "delete", documentName: NAMES[k], ids: l.map((d) => d._id) })), ...fit.go, ...loose] },
      { map: { ...map, levels: map.levels.filter((x) => x !== id) } },
      { ops: [{ action: "delete", documentName: "Level", ids: [id] }] }
    ],
    back: [
      { ops: [{ action: "create", documentName: "Level", data: [gone.source] }] }, { map },
      { ops: [...list.map(([k, l]) => ({ action: "create", documentName: NAMES[k], data: l })), ...fit.back, ...was] }
    ]
  };
}

/** The part of the map a slab of the tower shows: the building, so all floors line up; a cellar elsewhere shows itself. */
export function slabCrop(levels, boxes, size) {
  const join = (list) => { const x = Math.min(...list.map((b) => b.x)), y = Math.min(...list.map((b) => b.y)); return { x, y, w: Math.max(...list.map((b) => b.x + b.w)) - x, h: Math.max(...list.map((b) => b.y + b.h)) - y }; };
  const pad = (b) => { const s = Math.max(b.w, b.h) * 1.16; return { x: Math.round(b.x + b.w / 2 - s / 2), y: Math.round(b.y + b.h / 2 - s / 2), s: Math.round(s) }; };
  const house = levels.filter((l) => (l.role === "floor" || l.role === "ceiling") && boxes[l.id]).map((l) => boxes[l.id]);
  const main = pad(house.length ? join(house) : { x: 0, y: 0, w: size.width, h: size.height });
  return Object.fromEntries(levels.map((l) => {
    const b = boxes[l.id];
    const apart = l.role === "under" && b;
    return [l.id, apart ? pad(b) : main];
  }));
}
