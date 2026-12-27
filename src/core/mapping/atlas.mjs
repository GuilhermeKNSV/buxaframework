import { parseRegionUuid, storedRef } from "../scene/zones.mjs";
import { mapFlag, readMapFlag, readMaps } from "./build.mjs";

/**
 * An atlas: one scene with several maps, each on levels of its own (docs/MAPS_INDEX_AND_ATLAS_PLAN.md). Pure.
 * A scene is brought in as a copy: new ids, moved to the atlas's corner, sized to its squares. Edits come out as the
 * { steps, back } of core/mapping/levels, so the map editor can undo them.
 */
const FLAG = "buxaframework", SURFACE = 2;
const DOCS = { tiles: "Tile", walls: "Wall", lights: "AmbientLight", sounds: "AmbientSound", regions: "Region", notes: "Note", drawings: "Drawing", tokens: "Token" };
const fin = (v, or) => (Number.isFinite(v) ? v : or);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const own = (source) => source?.flags?.[FLAG] ?? {};
const items = (source) => Object.values(own(source).loot?.items ?? {});

// ── Ids ──────────────────────────────────────────────────────────────────────────
/** New ids for everything the scenes hold. sources: [scene source] → Map(sceneId → Map(old → new)). */
export function newIds(sources, newId) {
  return new Map(sources.map((s) => {
    const ids = new Map(), add = (id) => { if (id && !ids.has(id)) ids.set(id, newId()); };
    for (const k of ["levels", ...Object.keys(DOCS)]) for (const d of s[k] ?? []) { add(d._id); for (const b of d.behaviors ?? []) add(b._id); }
    for (const m of readMaps(s)) add(m.id);
    for (const r of items(s)) add(r.id);
    for (const b of own(s).buttons?.list ?? []) add(b.id);
    return [s._id, ids];
  }));
}

const LINK = /Scene\.([A-Za-z0-9]{16})(?:\.([A-Za-z]+)\.([A-Za-z0-9]{16}))?(?![A-Za-z0-9])/g;
const ID = /(?<![A-Za-z0-9])[A-Za-z0-9]{16}(?![A-Za-z0-9])/g;
/** Every id and link in the data follows its copy. File paths stay: a picture folder can carry a map's id in its name. */
function follow(value, ids, sceneId, target) {
  const mine = ids.get(sceneId);
  const text = (s) => {
    const linked = s.replace(LINK, (all, scene, type, id) => { const of = ids.get(scene); return !of ? all : !type ? `Scene.${target}` : of.has(id) ? `Scene.${target}.${type}.${of.get(id)}` : all; });
    return s.includes("/") ? linked : linked.replace(ID, (id) => mine.get(id) ?? id);
  };
  const walk = (v) => {
    if (typeof v === "string") return text(v);
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== "object") return v;
    return Object.fromEntries(Object.entries(v).filter(([k]) => k !== "_stats").map(([k, x]) => [mine.get(k) ?? k, walk(x)]));
  };
  return walk(value);
}

// ── Places and sizes ─────────────────────────────────────────────────────────────
/** at: { k, x, y }: a point p becomes p * k + (x, y). */
const mover = ({ k, x, y }) => ({ X: (v) => v * k + x, Y: (v) => v * k + y, S: (v) => v * k });
const points = (list, m) => list.map((v, i) => (i % 2 ? m.Y(v) : m.X(v)));

/** A zone's shape. Grid squares become rectangles: the atlas may have other squares, or none. */
function shapeAt(s, m, size) {
  const spot = (o) => (o ? { ...o, x: m.X(o.x), y: m.Y(o.y) } : o);
  if (s.type === "polygon") return [{ ...s, points: points(s.points, m), origin: spot(s.origin) }];
  if (s.type === "emanation") return [{ ...s, base: shapeAt(s.base, m, size)[0], radius: m.S(s.radius) }];
  if (s.type === "token") return [{ ...s, x: Math.round(m.X(s.x)), y: Math.round(m.Y(s.y)) }];
  if (s.type === "grid") {
    const rows = new Map();
    for (const { i, j } of s.offsets ?? []) rows.set(i, [...(rows.get(i) ?? []), j]);
    return [...rows].flatMap(([i, cols]) => cols.sort((a, b) => a - b).reduce((runs, j) => { const r = runs.at(-1); if (r && r.j + r.n === j) r.n += 1; else runs.push({ j, n: 1 }); return runs; }, [])
      .map((r) => ({ type: "rectangle", x: m.X(r.j * size), y: m.Y(i * size), width: m.S(r.n * size), height: m.S(size), rotation: 0, hole: s.hole ?? false })));
  }
  const next = { ...spot(s) };
  for (const k of ["width", "height", "radius", "radiusX", "radiusY", "innerWidth", "outerWidth", "length"]) if (Number.isFinite(next[k])) next[k] = m.S(next[k]);
  return [next];
}

const place = {
  walls: (d, m) => ({ ...d, c: points(d.c, m).map(Math.round) }),
  tiles: (d, m) => ({ ...d, x: Math.round(m.X(d.x)), y: Math.round(m.Y(d.y)), width: m.S(d.width), height: m.S(d.height) }),
  regions: (d, m, size) => ({ ...d, shapes: (d.shapes ?? []).flatMap((s) => shapeAt(s, m, size)) }),
  notes: (d, m) => ({ ...d, x: Math.round(m.X(d.x)), y: Math.round(m.Y(d.y)), iconSize: Math.max(32, Math.round(m.S(d.iconSize ?? 40))), fontSize: clamp(Math.round(m.S(d.fontSize ?? 32)), 8, 128) }),
  drawings: (d, m) => {
    const s = { ...d.shape };
    for (const k of ["width", "height", "radius"]) if (Number.isFinite(s[k])) s[k] = Math.round(m.S(s[k]));
    if (s.points) s.points = s.points.map((v) => m.S(v)); // counted from the drawing's own corner
    return { ...d, x: Math.round(m.X(d.x)), y: Math.round(m.Y(d.y)), shape: s, strokeWidth: Math.round(m.S(d.strokeWidth ?? 0)), fontSize: clamp(Math.round(m.S(d.fontSize ?? 48)), 8, 256) };
  }
};
const spotOnly = (d, m) => ({ ...d, x: Math.round(m.X(d.x)), y: Math.round(m.Y(d.y)) });

/** A level's own pictures as tiles, so they keep their size when the scene grows. rect: where the map lies. */
function picturesOf(level, { mapId, rect, showing, low }) {
  const bottom = fin(level.elevation?.bottom, 0), top = fin(level.elevation?.top, bottom + 10), t = level.textures ?? {}, ax = t.anchorX ?? 0.5, ay = t.anchorY ?? 0.5;
  return ["background", "foreground"].filter((k) => level[k]?.src).map((k) => {
    // The corner, unless it is turned: then it turns around its own anchor.
    const x = rect.x + rect.width / 2 + (t.offsetX ?? 0) * rect.k, y = rect.y + rect.height / 2 + (t.offsetY ?? 0) * rect.k, turned = Boolean(t.rotation);
    return {
      name: level.name, x: Math.round(turned ? x : x - ax * rect.width), y: Math.round(turned ? y : y - ay * rect.height), width: rect.width, height: rect.height, rotation: t.rotation ?? 0, locked: true,
      elevation: k === "background" ? bottom : top, sort: low - 1, levels: showing,
      texture: { src: level[k].src, tint: level[k].tint ?? "#ffffff", fit: t.fit ?? "fill", scaleX: t.scaleX ?? 1, scaleY: t.scaleY ?? 1, anchorX: turned ? ax : 0, anchorY: turned ? ay : 0, alphaThreshold: level[k].alphaThreshold ?? 0 },
      occlusion: { modes: k === "foreground" ? [SURFACE] : [], alpha: 0 }, flags: mapFlag("picture", { mapId, levelId: level._id })
    };
  });
}
const showing = (level, levels) => [level._id, ...levels.filter((o) => o._id !== level._id && (o.visibility?.levels ?? []).includes(level._id)).map((o) => o._id)];
const lowest = (tiles) => Math.min(0, ...(tiles ?? []).map((t) => t.sort ?? 0));

/** Four walls around a map that is smaller than its scene. */
export function edgeWalls(map, size, { x = 0, y = 0 } = {}) {
  if (map.width >= size.width && map.height >= size.height) return [];
  const W = Math.round(x + map.width), H = Math.round(y + map.height);
  return [[x, y, W, y], [W, y, W, H], [W, H, x, H], [x, H, x, y]].map((c) => ({ c, levels: map.levels, move: 20, light: 20, sight: 20, sound: 20, door: 0, ds: 0, dir: 0, flags: mapFlag("edge", { mapId: map.id }) }));
}

// ── A scene as maps of an atlas ──────────────────────────────────────────────────
/**
 * o: { source, from: { x, y } (its map's corner), ids (newIds), to: { id, size (px per square), x, y, sort, names }, keepToken(token) }
 * → { maps, levels, docs: { tiles, … }, loot: [record], buttons, shops, size }
 */
export function carryScene({ source, from = { x: 0, y: 0 }, ids, to, keepToken = () => true, newId }) {
  const k = to.size / source.grid.size, m = mover({ k, x: to.x - from.x * k, y: to.y - from.y * k });
  const s = follow(source, ids, source._id, to.id), all = s.levels.map((l) => l._id);
  const known = readMaps(s).map((x) => ({ ...x, levels: x.levels.filter((id) => all.includes(id)) })).filter((x) => x.levels.length);
  const loose = all.filter((id) => !known.some((x) => x.levels.includes(id)));
  if (loose.length) known.push({ id: newId(), name: source.name, levels: loose, ground: loose.includes(s.initialLevel) ? s.initialLevel : loose[0], ceiling: null, width: source.width, height: source.height });
  const taken = new Set(to.names ?? []);
  const maps = known.map((x, i) => {
    let name = x.name;
    for (let n = 2; taken.has(name); n += 1) name = `${x.name} ${n}`;
    taken.add(name);
    return { ...x, name, ground: x.levels.includes(x.ground) ? x.ground : x.levels[0], width: Math.round(x.width * k), height: Math.round(x.height * k), sort: to.sort + i };
  });
  const mapOf = (levelId) => maps.find((x) => x.levels.includes(levelId)) ?? maps[0];

  const docs = {}, gone = new Set();
  for (const name of Object.keys(DOCS)) {
    docs[name] = (s[name] ?? []).filter((d, i) => {
      if (name === "walls" && readMapFlag(d)?.kind === "edge") return false;
      if (name === "tokens" && !keepToken(source.tokens[i])) { gone.add(d._id); return false; }
      return true;
    }).map((d) => {
      const next = (place[name] ?? spotOnly)(d, m, source.grid.size);
      for (const key of ["_regions", "_movementHistory", "_shapeConstraints"]) delete next[key];
      // On no level in particular means on all: here that is its own map's, not its neighbours'.
      if (name === "tokens") next.level = all.includes(d.level) ? d.level : maps[0].ground;
      else next.levels = d.levels?.length ? d.levels : all;
      return next;
    });
  }
  // An aura goes with the token it belongs to.
  docs.regions = docs.regions.filter((d) => !gone.has(d.attachment?.token));
  const low = lowest(docs.tiles);
  const levels = s.levels.map((l, i) => {
    const x = mapOf(l._id), rect = { x: to.x, y: to.y, width: x.width, height: x.height, k };
    docs.tiles.push(...picturesOf(l, { mapId: x.id, rect, showing: showing(l, s.levels), low }).map((d) => ({ _id: newId(), ...d })));
    return { ...l, sort: to.sort + i, background: { ...l.background, src: null }, foreground: { ...l.foreground, src: null } };
  });
  const have = new Set(all);
  return {
    maps, levels, docs,
    loot: items(s).map((r) => ({ ...r, x: m.X(r.x), y: m.Y(r.y), size: m.S(r.size), level: have.has(r.level) ? r.level : maps[0].ground })),
    buttons: (own(s).buttons?.list ?? []).map((b) => ({ ...b, x: m.X(b.x), y: m.Y(b.y), map: b.map ?? maps[0].id })),
    shops: own(s).shops?.byButton ?? {},
    size: { width: Math.max(...maps.map((x) => x.width)), height: Math.max(...maps.map((x) => x.height)) }
  };
}

const op = (action, documentName, list) => ({ action, documentName, ...(action === "create" ? { data: list } : action === "update" ? { updates: list } : { ids: list }) });
const bare = (l) => ({ ...l, visibility: { ...l.visibility, levels: [] } });

/** Brings carried scenes into an atlas. source: the atlas · origin: its maps' corner. → { level, mapId, steps, back } */
export function planBring({ source, origin = { x: 0, y: 0 }, carried, ids, newId }) {
  const live = structuredClone(source), was = { width: live.width, height: live.height };
  const size = { width: Math.max(was.width, ...carried.map((c) => c.size.width)), height: Math.max(was.height, ...carried.map((c) => c.size.height)) };
  const levels = carried.flatMap((c) => c.levels), maps = carried.flatMap((c) => c.maps), old = readMaps(live);
  const docs = Object.fromEntries(Object.keys(DOCS).map((k) => [k, carried.flatMap((c) => c.docs[k])]));
  const closed = new Set((live.walls ?? []).map(readMapFlag).filter((f) => f?.kind === "edge").map((f) => f.mapId));
  docs.walls.push(...[...old.filter((m) => !closed.has(m.id)), ...maps].flatMap((m) => edgeWalls(m, size, origin)).map((w) => ({ _id: newId(), ...w })));
  // A way that led to one of those scenes now leads to its copy in here.
  const ways = (live.regions ?? []).flatMap((d) => {
    const zone = own(d).zone, p = parseRegionUuid(zone?.to), next = p && ids?.get(p.sceneId)?.get(p.regionId);
    return next ? [{ _id: d._id, was: zone.to, now: storedRef(`Scene.${live._id}.Region.${next}`, live._id) }] : [];
  });
  const lead = (key) => (ways.length ? [op("update", "Region", ways.map((w) => ({ _id: w._id, flags: { [FLAG]: { zone: { to: w[key] } } } })))] : []);
  const loot = carried.flatMap((c) => c.loot), buttons = carried.flatMap((c) => c.buttons), shops = Object.assign({}, ...carried.map((c) => c.shops)), box = Object.fromEntries(loot.map((r) => [r.id, { record: r }]));
  const list = Object.entries(DOCS).filter(([k]) => docs[k].length), grows = size.width > was.width || size.height > was.height, press = buttons.length > 0;
  return {
    level: maps[0].ground, mapId: maps[0].id, size,
    steps: [
      { ops: [op("create", "Level", levels.map(bare))] }, { maps }, ...(grows ? [{ scene: size }] : []),
      { ops: [op("update", "Level", levels.map((l) => ({ _id: l._id, visibility: { levels: l.visibility?.levels ?? [] } }))), ...list.map(([k, n]) => op("create", n, docs[k])), ...lead("now")] },
      ...(loot.length ? [{ loot: { create: loot.map((r) => ({ id: r.id })), box } }] : []), ...(press ? [{ buttons: { add: buttons, shops } }] : [])
    ],
    back: [
      ...(press ? [{ buttons: { remove: buttons.map((b) => b.id) } }] : []), ...(loot.length ? [{ loot: { remove: loot.map((r) => r.id), box } }] : []),
      { ops: [...list.map(([k, n]) => op("delete", n, docs[k].map((d) => d._id))), ...lead("was")] },
      ...(grows ? [{ scene: was }] : []), { maps: maps.map((m) => ({ id: m.id, gone: true })) }, { ops: [op("delete", "Level", levels.map((l) => l._id))] }
    ]
  };
}

/** An empty scene of one floor, to carry in as a blank map. */
export function blankSource({ id, levelId, name, width, height, size, color = "#3a3f36" }) {
  return { _id: id, name, width, height, grid: { size }, initialLevel: levelId, flags: {}, levels: [{ _id: levelId, name: "Ground", elevation: { bottom: 0, top: 10 }, visibility: { levels: [] }, background: { color, src: null } }] };
}

/** A new scene out of the first carried one, everything in one create. env: the scene's own settings (environment, fog …). */
export function atlasScene({ id, name, first, base, newId }) {
  const size = first.size, walls = [...first.docs.walls, ...first.maps.flatMap((m) => edgeWalls(m, size)).map((w) => ({ _id: newId(), ...w }))];
  return {
    ...base, _id: id, name, active: false, navigation: true, padding: 0, ...size, initialLevel: first.maps[0].ground, levels: first.levels, ...first.docs, walls,
    flags: { [FLAG]: { mapping: { schemaVersion: 1, rev: 1, maps: Object.fromEntries(first.maps.map(({ id: k, ...m }) => [k, m])) } } }
  };
}

/** Level pictures become tiles and everything gets the levels it is on: only then can another map come in. → steps, or null */
export function planFlat(source, { origin = { x: 0, y: 0 }, newId }) {
  const live = structuredClone(source), maps = readMaps(live), ids = live.levels.map((l) => l._id), low = lowest(live.tiles), ops = [], tiles = [], off = [];
  for (const l of live.levels) {
    const m = maps.find((x) => x.levels.includes(l._id)) ?? maps[0], made = picturesOf(l, { mapId: m.id, rect: { ...origin, width: m.width, height: m.height, k: 1 }, showing: showing(l, live.levels), low });
    if (!made.length) continue;
    tiles.push(...made.map((d) => ({ _id: newId(), ...d })));
    off.push({ _id: l._id, background: { src: null }, foreground: { src: null } });
  }
  if (tiles.length) ops.push(op("create", "Tile", tiles), op("update", "Level", off));
  for (const [k, n] of Object.entries(DOCS)) {
    const wide = k === "tokens" ? [] : (live[k] ?? []).filter((d) => !d.levels?.length);
    if (wide.length) ops.push(op("update", n, wide.map((d) => ({ _id: d._id, levels: ids }))));
  }
  return ops.length ? [{ ops }] : null;
}

/** A map goes with all its floors and what is only on them. → { steps, back }, or { stop: "last" | "tokens", n } */
export function planDeleteMap(source, map) {
  const live = structuredClone(source), maps = readMaps(live), rest = maps.filter((m) => m.id !== map.id);
  if (!rest.length) return { stop: "last" };
  const gone = new Set(map.levels.filter((id) => !rest.some((m) => m.levels.includes(id)))), n = (live.tokens ?? []).filter((t) => gone.has(t.level)).length;
  if (n) return { stop: "tokens", n };
  const dead = [], loose = [], was = [];
  for (const [k, name] of Object.entries(DOCS)) {
    if (k === "tokens") continue;
    const list = live[k] ?? [], mine = list.filter((d) => d.levels?.length && d.levels.every((id) => gone.has(id))), some = list.filter((d) => !mine.includes(d) && d.levels?.some((id) => gone.has(id)));
    if (mine.length) dead.push([name, mine]);
    if (some.length) { loose.push(op("update", name, some.map((d) => ({ _id: d._id, levels: d.levels.filter((id) => !gone.has(id)) })))); was.push(op("update", name, some.map((d) => ({ _id: d._id, levels: d.levels })))); }
  }
  const levels = live.levels.filter((l) => gone.has(l._id)), see = live.levels.filter((l) => !gone.has(l._id) && (l.visibility?.levels ?? []).some((id) => gone.has(id)));
  if (see.length) {
    loose.push(op("update", "Level", see.map((l) => ({ _id: l._id, visibility: { levels: l.visibility.levels.filter((id) => !gone.has(id)) } }))));
    was.push(op("update", "Level", see.map((l) => ({ _id: l._id, visibility: { levels: l.visibility.levels } }))));
  }
  const loot = items(live).filter((r) => gone.has(r.level)).map((r) => r.id), box = {}, start = gone.has(live.initialLevel), press = (own(live).buttons?.list ?? []).filter((b) => b.map === map.id), sold = own(live).shops?.byButton ?? {};
  return {
    level: rest[0].ground,
    steps: [
      ...(press.length ? [{ buttons: { remove: press.map((b) => b.id) } }] : []), ...(loot.length ? [{ loot: { remove: loot, box } }] : []), ...(start ? [{ scene: { initialLevel: rest[0].ground } }] : []),
      { ops: [...dead.map(([name, l]) => op("delete", name, l.map((d) => d._id))), ...loose] }, { maps: [{ id: map.id, gone: true }] }, { ops: [op("delete", "Level", levels.map((l) => l._id))] }
    ],
    back: [
      { ops: [op("create", "Level", levels.map(bare))] }, { maps: [map] },
      { ops: [op("update", "Level", levels.map((l) => ({ _id: l._id, visibility: { levels: l.visibility?.levels ?? [] } }))), ...dead.map(([name, l]) => op("create", name, l)), ...was] },
      ...(start ? [{ scene: { initialLevel: live.initialLevel } }] : []), ...(loot.length ? [{ loot: { create: loot.map((id) => ({ id })), box } }] : []),
      ...(press.length ? [{ buttons: { add: press, shops: Object.fromEntries(press.filter((b) => sold[b.id]).map((b) => [b.id, sold[b.id]])) } }] : [])
    ]
  };
}

export const planRenameMap = (map, name) => ({ steps: [{ maps: [{ ...map, name }] }], back: [{ maps: [map] }] });
