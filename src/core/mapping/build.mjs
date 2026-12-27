import { AREA_COLORS, areaFlag } from "../scene/areas.mjs";
import { readZone, ZONE_VERSION } from "../scene/zones.mjs";

/**
 * Plan + stored pictures → native Foundry documents (plan step 4), and the re-import comparison (decision 11). Pure.
 * Every document carries the mapping flag; `sig` is what the import wrote, so a later hand change can be told.
 */
export const MAPPING_VERSION = 1;
const FLAG = "buxaframework";
const SURFACE = 2;

export const mapFlag = (kind, { mapId, levelId = null, importId = null, source = "import", ...extra }) =>
  ({ [FLAG]: { mapping: { schemaVersion: MAPPING_VERSION, kind, mapId, levelId, source, importId, state: "intact", variants: {}, ...extra } } });

/** The mapping flag of a document's source, or null (missing, damaged or from a newer version: left alone). */
export function readMapFlag(source) {
  const f = source?.flags?.[FLAG]?.mapping;
  return f && typeof f === "object" && f.schemaVersion === MAPPING_VERSION && typeof f.kind === "string" ? f : null;
}

/** The maps of a scene, in order: [{ id, name, levels, ground, ceiling, width, height, sort }]. */
export function readMaps(sceneSource) {
  const f = sceneSource?.flags?.[FLAG]?.mapping;
  if (!f || f.schemaVersion !== MAPPING_VERSION || !f.maps || typeof f.maps !== "object") return [];
  return Object.entries(f.maps).filter(([, m]) => m && Array.isArray(m.levels)).map(([id, m]) => ({ id, ...m })).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
}

const r = (v) => Math.round(Number(v) * 100) / 100;
/** What a document looked like, short enough for a flag. */
export function signature(kind, d) {
  if (kind === "wall") return [d.c.join(","), d.move, d.light, d.sight, d.sound, d.door, d.dir].join("|");
  if (kind === "light") return [d.x, d.y, r(d.config?.dim ?? 0), r(d.config?.bright ?? 0), String(d.config?.color ?? "").toLowerCase(), r(d.config?.alpha ?? 0.5)].join("|");
  if (kind === "stairs") { const s = d.shapes?.[0] ?? {}; return [r(s.x), r(s.y), r(s.width), r(s.height)].join("|"); }
  return "";
}

/** Both ends of stairs, on the same spot of two floors: two linked teleport zones. flagsOf(level): their mapping flag. */
export function stairsPair({ name, shape, a, b, ids, flagsOf }) {
  return [[ids[0], a, ids[1]], [ids[1], b, ids[0]]].map(([_id, level, to]) => ({
    _id, name, color: AREA_COLORS.teleport, levels: [level], elevation: { bottom: null, top: null }, shapes: [structuredClone(shape)], behaviors: [],
    flags: { [FLAG]: { area: areaFlag("teleport"), zone: { schemaVersion: ZONE_VERSION, to, type: "instant", text: "", button: "", fade: false }, ...flagsOf(level) } }
  }));
}

/**
 * o: { plan, pictures: { [levelKey]: { pieces: [{ x, y, width, height, src }], outline: [{ hole, points }] } },
 *      ids: { mapId, importId, levels: { [key]: id } }, sort (first level sort), size: { width, height } (the scene's),
 *      newId (stairs know each other by id) }
 * → { levels, tiles, walls, lights, regions, map }
 */
export function buildMap({ plan, pictures, ids, sort = 0, size = plan, newId }) {
  const { mapId, importId } = ids;
  const idOf = (k) => ids.levels[k];
  const base = { mapId, importId };
  const all = plan.levels.map((l) => idOf(l.key));
  const levels = plan.levels.map((l, i) => ({
    _id: idOf(l.key), name: l.name, sort: sort + i, elevation: { bottom: l.bottom, top: l.top }, visibility: { levels: l.sees.map(idOf) },
    background: { color: "#000000", src: null },
    flags: mapFlag("level", { ...base, levelId: idOf(l.key), role: l.role, step: l.step })
  }));
  const tiles = plan.levels.flatMap((l) => (pictures[l.key]?.pieces ?? []).map((p, i) => ({
    name: l.name, x: p.x, y: p.y, width: p.width, height: p.height, elevation: l.bottom, sort: i, locked: true,
    // Foundry draws a tile only on the levels it lists: its own, and every level that shows this one.
    levels: [idOf(l.key), ...plan.levels.filter((o) => o.sees.includes(l.key)).map((o) => idOf(o.key))],
    texture: { src: p.src, anchorX: 0, anchorY: 0 },
    // Only what can hang over somebody's head goes away for a token under it.
    occlusion: { modes: l.role === "floor" || l.role === "ceiling" ? [SURFACE] : [], alpha: 0 },
    flags: mapFlag("picture", { ...base, levelId: idOf(l.key) })
  })));
  const walls = plan.walls.map((w) => {
    const d = { c: w.c, levels: [idOf(w.level)], move: w.move, light: w.light, sight: w.sight, sound: w.sound, door: w.door, ds: w.ds, dir: w.dir };
    return { ...d, flags: mapFlag(w.kind, { ...base, levelId: idOf(w.level), sig: signature("wall", d) }) };
  });
  // A map smaller than the scene is closed off at its own edge.
  if (size.width > plan.width || size.height > plan.height) {
    const W = plan.width, H = plan.height;
    for (const c of [[0, 0, W, 0], [W, 0, W, H], [W, H, 0, H], [0, H, 0, 0]]) walls.push({ c, levels: all, move: 20, light: 20, sight: 20, sound: 20, door: 0, ds: 0, dir: 0, flags: mapFlag("edge", base) });
  }
  const lights = plan.lights.map((l) => {
    const d = { x: l.x, y: l.y, elevation: l.elevation, rotation: l.rotation, walls: l.walls, vision: l.vision, levels: [idOf(l.level)], config: l.config };
    return { ...d, flags: mapFlag("light", { ...base, levelId: idOf(l.level), sig: signature("light", d) }) };
  });
  const regions = [];
  // Each floor and the roof is a native surface at its own height, cut to the real outline of its picture.
  // It reaches down to the lowest floor: Foundry opens only the nearest surface over a token, plus those whose own height
  // range holds the token. Otherwise the roof shows through the stairwell two floors down.
  const base0 = Math.min(...plan.levels.map((l) => l.bottom));
  plan.levels.forEach((l, i) => {
    const under = plan.levels[i - 1];
    const outline = pictures[l.key]?.outline ?? [];
    if (!under || !outline.length) return;
    regions.push({
      name: `${l.name} (surface)`, color: "#46526f", levels: all, locked: true, visibility: 0, elevation: { bottom: base0, top: l.bottom },
      shapes: outline.map((o) => ({ type: "polygon", points: o.points, hole: o.hole })),
      behaviors: [{ name: "Surface", type: "defineSurface", system: { placement: "top", light: true, move: false, sight: true, sound: true, occlusion: true, exposure: true, culling: false } }],
      flags: mapFlag("surface", { ...base, levelId: idOf(l.key) })
    });
  });
  for (const s of plan.stairs) {
    const nameOf = (k) => plan.levels.find((l) => l.key === k).name;
    const shape = { type: "rectangle", x: s.x, y: s.y, width: s.width, height: s.height, rotation: s.rotation, hole: false }, sig = signature("stairs", { shapes: [shape] });
    regions.push(...stairsPair({ name: `${nameOf(s.from)} ↔ ${nameOf(s.to)}`, shape, a: idOf(s.from), b: idOf(s.to), ids: [newId(), newId()], flagsOf: (levelId) => mapFlag("stairs", { ...base, levelId, sig })[FLAG] }));
  }
  const byRole = (role) => idOf(plan.levels.find((l) => l.role === role)?.key) ?? null;
  const map = { name: plan.name, levels: all, ground: byRole("ground"), ceiling: byRole("ceiling"), width: plan.width, height: plan.height, sort };
  return { levels, tiles, walls, lights, regions, map };
}

/** A whole new scene. Gridless always (owner rule); the file's square size stays for measuring. */
export function buildScene(plan, built, { folder = null, thumb = null } = {}) {
  const { map, ...docs } = built;
  return {
    name: plan.name, folder, thumb, active: false, navigation: false, width: plan.width, height: plan.height, padding: 0,
    grid: { type: 0, size: plan.grid.size, distance: plan.grid.distance, units: plan.grid.units },
    tokenVision: true, fog: { mode: 1 },
    environment: { darknessLevel: plan.darkness, globalLight: { enabled: plan.globalLight } },
    initialLevel: map.ground, ...docs,
    flags: { [FLAG]: { mapping: { schemaVersion: MAPPING_VERSION, maps: { [docs.levels[0].flags[FLAG].mapping.mapId]: map }, rev: 1 } } }
  };
}

const EDITABLE = { walls: "wall", lights: "light", regions: "stairs" };

/** Objects of an earlier import that were changed by hand since: { [collection]: [{ id, sig }] }. */
export function handChanged(existing, mapId) {
  const out = {};
  for (const [name, kind] of Object.entries(EDITABLE)) {
    out[name] = (existing[name] ?? []).filter((d) => { const f = readMapFlag(d); return f?.mapId === mapId && f.source === "import" && f.sig && f.sig !== signature(kind, d); })
      .map((d) => ({ id: d._id, sig: readMapFlag(d).sig }));
  }
  return out;
}

/**
 * What a re-import removes and adds. Hand-made objects and other maps are never touched. keep: hand-changed objects stay and
 * the file's own version of them is left out.
 */
export function planReimport(existing, built, mapId, { keep = true } = {}) {
  const changed = handChanged(existing, mapId);
  // Stairs are two regions: one changed end keeps both. Stairs above each other look the same, so their floors count too.
  const twin = (list, d) => list.find((x) => x._id && x._id === readZone(d.flags?.[FLAG]?.zone)?.to);
  const have = existing.regions ?? [];
  for (const m of [...changed.regions]) { const t = twin(have, have.find((d) => d._id === m.id)); if (t && !changed.regions.some((c) => c.id === t._id)) changed.regions.push({ id: t._id, sig: readMapFlag(t)?.sig, twin: true }); }
  const key = (list, d) => { const f = readMapFlag(d), t = twin(list, d); return t ? [f.sig, f.levelId, readMapFlag(t)?.levelId].join("|") : f?.sig; };
  const remove = {}, create = {};
  for (const name of ["tiles", "walls", "lights", "regions"]) {
    const mine = keep ? changed[name] ?? [] : [];
    const kept = new Set(mine.map((m) => m.id));
    remove[name] = (existing[name] ?? []).filter((d) => { const f = readMapFlag(d); return f?.mapId === mapId && f.source === "import" && !kept.has(d._id); }).map((d) => d._id);
    const taken = new Map();
    for (const m of mine) { const k = key(existing[name], existing[name].find((d) => d._id === m.id)); taken.set(k, (taken.get(k) ?? 0) + 1); }
    create[name] = built[name].filter((d) => {
      const k = key(built[name], d), n = taken.get(k) ?? 0;
      if (n) taken.set(k, n - 1);
      return !n;
    });
  }
  return { remove, create, changed: Object.values(changed).reduce((s, l) => s + l.filter((m) => !m.twin).length, 0) };
}
