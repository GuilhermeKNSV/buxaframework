import { paint, paintPreview } from "./walls.mjs";

/**
 * Map files → one plan (docs/BUXA_MAPPING_PLAN.md step 2). Two formats: Dungeon Alchemist's Foundry V14 JSON (native scene
 * data with levels) and Universal VTT (.dd2vtt / .uvtt: one picture, grid units). Pure: pictures stay as their data text.
 *
 * plan: { format, name, width, height, grid: { size, distance, units }, darkness, globalLight, levels, walls, lights, stairs, notes }
 * level: { key, name, role: "ground" | "ceiling" | "floor" | "below", bottom, top, sees: [key], picture: string | null }
 * wall: { level, kind: "wall" | "door" | "window", c, move, light, sight, sound, door, ds, dir }
 */
export const WALL = Object.freeze({ move: 20, light: 20, sight: 20, sound: 20, door: 0, ds: 0, dir: 0 });
export const LOOKS = Object.freeze({
  wall: WALL,
  door: Object.freeze({ ...WALL, door: 1 }),
  window: Object.freeze({ ...WALL, light: 0, sight: 0, sound: 0 })
});

export class MapFileError extends Error {
  constructor(code) { super(code); this.code = code; }
}

const num = (v, or = 0) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Number(v) : or);
const list = (v) => (Array.isArray(v) ? v : []);
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** What a wall is, from its native fields. */
export function wallKind(w) {
  if (num(w.door) > 0) return "door";
  return num(w.move, 20) > 0 && num(w.sight, 20) === 0 ? "window" : "wall";
}

/** File name without its folder and ending. */
export const mapName = (file) => String(file ?? "").replace(/^.*[\\/]/, "").replace(/\.(json|dd2vtt|uvtt|df2vtt)$/i, "").trim();

/** Read an already JSON-parsed map file. Throws MapFileError("unknown-format" | "no-picture" | "bad-size"). */
export function readMapFile(data, fileName = "") {
  if (!isObject(data)) throw new MapFileError("unknown-format");
  if (isObject(data.resolution) && (data.image || data.line_of_sight)) return readUvtt(data, fileName);
  if (Array.isArray(data.levels) && data.width && data.height) return readFoundry(data, fileName);
  throw new MapFileError("unknown-format");
}

function checkSize(w, h) {
  if (!(w >= 50 && h >= 50 && w <= 100000 && h <= 100000)) throw new MapFileError("bad-size");
}

/* ---------------------------------------- Dungeon Alchemist, Foundry V14 ---------------------------------------- */

/** Roles from the file's own first level: what lies under it, the floors above it, and the roof (a top level without walls). */
export function levelRoles(levels, groundKey, wallsOn) {
  const sorted = [...levels].sort((a, b) => a.bottom - b.bottom || a.order - b.order);
  const g = Math.max(0, sorted.findIndex((l) => l.key === groundKey));
  const last = sorted.length - 1;
  return sorted.map((l, i) => ({
    ...l, role: i === g ? "ground" : i < g ? "below" : i === last && !wallsOn(l.key) ? "ceiling" : "floor", step: i - g
  }));
}

/** Exporter names ("Layer_02") become plain ones; names somebody typed are kept. */
export function levelName(level) {
  if (level.name && !/^(layer|level)[ _-]?\d+$/i.test(level.name)) return level.name;
  if (level.role === "ground") return "Ground";
  if (level.role === "ceiling") return "Ceiling";
  if (level.role === "below") return level.step === -1 ? "Underground" : `Underground ${-level.step}`;
  return `Floor ${level.step + 1}`;
}

function readFoundry(d, fileName) {
  const width = Math.round(num(d.width)), height = Math.round(num(d.height));
  checkSize(width, height);
  const notes = [];
  const note = (code, n = 1, extra = {}) => { if (n) notes.push({ code, n, ...extra }); };
  const raw = d.levels.filter(isObject).map((l, i) => ({
    key: String(l._id ?? l.name ?? i), name: String(l.name ?? ""), order: i, bottom: num(l.elevation?.bottom), top: num(l.elevation?.top, num(l.elevation?.bottom) + 10),
    picture: typeof l.background?.src === "string" && l.background.src ? l.background.src : null
  }));
  if (!raw.length) throw new MapFileError("unknown-format");
  if (!raw.some((l) => l.picture)) throw new MapFileError("no-picture");
  const keys = new Set(raw.map((l) => l.key));
  const on = (doc) => { const own = list(doc.levels).map(String).filter((k) => keys.has(k)); return own.length ? own : list(doc.levels).length ? [] : [...keys]; };

  const walls = [];
  let badWalls = 0;
  for (const w of list(d.walls)) {
    const c = list(w?.c).map((v) => Math.round(num(v, NaN)));
    const at = isObject(w) ? on(w) : [];
    if (c.length !== 4 || c.some(Number.isNaN) || (c[0] === c[2] && c[1] === c[3]) || !at.length) { badWalls += 1; continue; }
    const f = Object.fromEntries(Object.keys(WALL).map((k) => [k, num(w[k], WALL[k])]));
    for (const level of at) walls.push({ level, kind: wallKind(f), c, ...f });
  }
  note("walls-skipped", badWalls);

  const ground = keys.has(String(d.initialLevel)) ? String(d.initialLevel) : [...raw].sort((a, b) => Math.abs(a.bottom) - Math.abs(b.bottom))[0].key;
  const levels = levelRoles(raw, ground, (k) => walls.some((w) => w.level === k)).map(({ order: _o, ...l }) => ({ ...l, name: levelName(l) }));
  if (levels.length > 1 && !levels.some((l) => l.role === "ceiling")) {
    const top = levels.at(-1);
    levels.push({ key: "ceiling", name: "Ceiling", role: "ceiling", step: top.step + 1, bottom: top.top, top: top.top + (top.top - top.bottom || 10), picture: null });
    note("ceiling-added");
  }

  const lights = [];
  for (const l of list(d.lights)) {
    if (!isObject(l) || !Number.isFinite(l.x) || !Number.isFinite(l.y)) { note("lights-skipped"); continue; }
    const cfg = isObject(l.config) ? l.config : {};
    for (const level of on(l)) lights.push({ level, x: Math.round(l.x), y: Math.round(l.y), elevation: num(l.elevation, levels.find((v) => v.key === level).bottom), rotation: num(l.rotation), walls: l.walls !== false, vision: l.vision === true, config: cfg });
  }

  const stairs = [];
  const linked = new Set();
  let otherRegions = 0;
  for (const r of list(d.regions)) {
    const at = isObject(r) ? on(r) : [];
    const shape = list(r?.shapes).find((s) => s?.type === "rectangle" && s.width > 0 && s.height > 0);
    if (!shape || at.length !== 2 || !list(r.behaviors).some((b) => b?.type === "changeLevel")) { otherRegions += 1; continue; }
    const [a, b] = levels.filter((l) => at.includes(l.key));
    stairs.push({ from: a.key, to: b.key, x: shape.x, y: shape.y, width: shape.width, height: shape.height, rotation: num(shape.rotation), bottom: a.bottom, top: b.top });
    linked.add(a.key).add(b.key);
    if (b.role === "ceiling") note("stairs-to-roof", 1, { level: a.name });
  }
  note("regions-skipped", otherRegions);
  for (const l of levels) if (l.role !== "ground" && l.role !== "ceiling" && !linked.has(l.key)) note("level-unreachable", 1, { level: l.name });
  for (const k of ["tiles", "drawings", "sounds", "notes", "tokens"]) note(`${k}-skipped`, list(d[k]).length);

  return finish({
    format: "foundry", name: mapName(fileName) || String(d.name ?? "") || "Map", width, height,
    grid: { size: Math.max(20, Math.round(num(d.grid?.size, 100))), distance: num(d.grid?.distance, 5) || 5, units: String(d.grid?.units ?? "ft") },
    darkness: Math.min(1, Math.max(0, num(d.environment?.darknessLevel))), globalLight: d.environment?.globalLight?.enabled !== false,
    levels, walls, lights, stairs, notes
  });
}

/* ---------------------------------------- Universal VTT ---------------------------------------- */

/** "ffFFB840" (alpha first) or "FFB840" → "#ffb840". */
export function uvttColor(v) {
  const m = /^#?(?:[0-9a-f]{2})?([0-9a-f]{6})$/i.exec(String(v ?? ""));
  return m ? `#${m[1].toLowerCase()}` : null;
}

function readUvtt(d, fileName) {
  const size = Math.max(20, Math.round(num(d.resolution.pixels_per_grid, 100)));
  const width = Math.round(num(d.resolution.map_size?.x) * size), height = Math.round(num(d.resolution.map_size?.y) * size);
  checkSize(width, height);
  if (typeof d.image !== "string" || d.image.length < 32) throw new MapFileError("no-picture");
  const ox = num(d.resolution.map_origin?.x), oy = num(d.resolution.map_origin?.y);
  const px = (p) => [Math.round((num(p?.x, NaN) - ox) * size), Math.round((num(p?.y, NaN) - oy) * size)];
  const level = "ground";
  const notes = [];
  let walls = [];
  let bad = 0;
  const push = (c, kind) => {
    if (c.some((v) => !Number.isFinite(v)) || (c[0] === c[2] && c[1] === c[3])) { bad += 1; return; }
    walls.push({ id: `w${walls.length}`, level, kind, c, ...LOOKS[kind] });
  };
  for (const line of [...list(d.line_of_sight), ...list(d.objects_line_of_sight)]) {
    const pts = list(line).map(px);
    for (let i = 1; i < pts.length; i += 1) push([...pts[i - 1], ...pts[i]], "wall");
  }
  // A door drawn on top of a wall takes that part of it; one in a gap simply fills the gap.
  let cutId = 0;
  for (const p of list(d.portals)) {
    const [a, b] = list(p?.bounds).map(px);
    if (!a || !b || [...a, ...b].some((v) => !Number.isFinite(v)) || (a[0] === b[0] && a[1] === b[1])) { bad += 1; continue; }
    const kind = p.closed === false ? "window" : "door";
    const stroke = [{ x: a[0], y: a[1] }, { x: b[0], y: b[1] }, { look: { kind, ...LOOKS[kind] }, reach: 3, min: 2 }];
    // Only a wall that runs along the whole door is cut, not one it merely touches.
    const over = paintPreview(walls, ...stroke);
    const long = (c) => Math.hypot(c[2] - c[0], c[3] - c[1]);
    const cut = over && long(over) > 0.9 * long([...a, ...b]) ? paint(walls, ...stroke) : null;
    if (!cut) { push([...a, ...b], kind); continue; }
    const gone = new Set(cut.remove);
    const moved = new Map(cut.update.map((u) => [u.id, u.c]));
    walls = walls.filter((w) => !gone.has(w.id)).map((w) => (moved.has(w.id) ? { ...w, c: moved.get(w.id) } : w));
    for (const w of cut.create) { cutId += 1; walls.push({ ...w, id: `p${cutId}`, level }); }
  }
  if (bad) notes.push({ code: "walls-skipped", n: bad });
  // The picture already shows the glow of its lamps: they come on as the scene gets dark, or the map is lit twice.
  const baked = d.environment?.baked_lighting === true;
  const lights = [];
  for (const l of list(d.lights)) {
    const [x, y] = px(l?.position);
    const range = num(l?.range) * 5;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !(range > 0)) { notes.push({ code: "lights-skipped", n: 1 }); continue; }
    lights.push({ level, x, y, elevation: 0, rotation: 0, walls: l.shadows !== false, vision: false,
      config: { dim: Math.round(range * 100) / 100, bright: Math.round(range * 50) / 100, color: uvttColor(l.color), alpha: Math.round(Math.min(0.2, Math.max(0.04, num(l.intensity, 0.5) * 0.2)) * 100) / 100, ...(baked ? { darkness: { min: 0.15, max: 1 } } : {}) } });
  }
  if (baked && lights.length) notes.push({ code: "lights-baked", n: lights.length });
  return finish({
    format: "uvtt", name: mapName(fileName) || "Map", width, height, grid: { size, distance: 5, units: "ft" }, darkness: 0, globalLight: true,
    levels: [{ key: level, name: "Ground", role: "ground", step: 0, bottom: 0, top: 10, picture: d.image }],
    walls: walls.map(({ id: _id, ...w }) => w), lights, stairs: [], notes
  });
}

/* ---------------------------------------- both ---------------------------------------- */

/**
 * Who shows whom (owner 2026-12-26): from above you see below; from below only the roof is drawn, never the floors in
 * between. A cave sees only what lies deeper.
 */
export function seenLevels(level, levels) {
  const below = levels.filter((l) => l.bottom < level.bottom && l !== level);
  const roof = level.role === "ground" || level.role === "floor" ? levels.filter((l) => l.role === "ceiling") : [];
  return [...below, ...roof].map((l) => l.key);
}

function finish(plan) {
  // The same note on the same level is counted once.
  const notes = [];
  for (const n of plan.notes) {
    const same = notes.find((o) => o.code === n.code && o.level === n.level);
    if (same) same.n += n.n; else notes.push({ ...n });
  }
  return { ...plan, notes, levels: plan.levels.map((l) => ({ ...l, sees: seenLevels(l, plan.levels) })) };
}

/** The report's table: one row per level, highest first. */
export function countPlan(plan) {
  return [...plan.levels].reverse().map((l) => {
    const of = (kind) => plan.walls.filter((w) => w.level === l.key && w.kind === kind).length;
    return { key: l.key, name: l.name, walls: of("wall"), doors: of("door"), windows: of("window"), lights: plan.lights.filter((x) => x.level === l.key).length };
  });
}
