import { mapFlag, readMapFlag, readMaps } from "./build.mjs";
import { levelsOf, seen } from "./levels.mjs";

/**
 * Floors and roofs somebody makes by hand with Foundry's own Tiles (plan step 10). A large tile lying exactly on a floor of a map
 * becomes that floor's picture: it shows on every floor that looks down on it, and trapdoors can cut it. All such pictures of a
 * floor together make its native surface, so a hand-made roof hides who is inside like an imported one. Pure.
 */
const SURFACE = 4, BIG = 2;
const copy = (v) => structuredClone(v);
export const surfaceData = ({ id, name, levels, bottom, top, shapes, flags }) => ({
  ...(id ? { _id: id } : {}), name: `${name} (surface)`, color: "#46526f", levels, locked: true, visibility: 0, elevation: { bottom, top }, shapes,
  behaviors: [{ name: "Surface", type: "defineSurface", system: { placement: "top", light: true, move: false, sight: true, sound: true, occlusion: true, exposure: true, culling: false } }], flags
});

/** Points of a picture (0 to 1 in it) → where a tile shows them on the map. */
export function onTile(t, points) {
  const { anchorX = 0, anchorY = 0, scaleX = 1, scaleY = 1 } = t.texture ?? {}, a = ((t.rotation ?? 0) * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a), out = [];
  for (let i = 0; i < points.length; i += 2) {
    const x = ((scaleX < 0 ? 1 - points[i] : points[i]) - anchorX) * t.width, y = ((scaleY < 0 ? 1 - points[i + 1] : points[i + 1]) - anchorY) * t.height;
    out.push(Math.round(t.x + x * cos - y * sin), Math.round(t.y + x * sin + y * cos));
  }
  return out;
}

/** Which tiles are a floor nobody told Buxa about yet. */
function planAdopt(source, map, levels) {
  const grid = source.grid?.size ?? 100, go = [], back = [];
  for (const t of source.tiles ?? []) {
    if (readMapFlag(t) || t.hidden || !t.texture?.src || !t.levels?.length || Math.min(t.width, t.height) < BIG * grid) continue;
    const l = levels.find((x) => x.bottom === t.elevation && t.levels.includes(x.id));
    if (!l) continue;
    const shows = levels.filter((o) => o === l || seen(o, levels).includes(l.id)).map((o) => o.id), over = l.role === "floor" || l.role === "ceiling";
    go.push({ _id: t._id, levels: shows, occlusion: { modes: over ? [SURFACE] : [], alpha: 0 }, flags: mapFlag("picture", { mapId: map.id, levelId: l.id, source: "hand" }) });
    back.push({ _id: t._id, levels: copy(t.levels), occlusion: copy(t.occlusion ?? {}) });
  }
  return { go, back };
}

/**
 * outlineOf(src) → [{ hole, points (0 to 1 in the picture) }]. rect: where a floor's own background picture lies.
 * → { steps, back } or null when all is as it should be.
 */
export async function planRoofs(live, { outlineOf, newId, rect }) {
  const source = { ...live, regions: copy(live.regions ?? []), tiles: copy(live.tiles ?? []) };
  const tiles = [], tilesBack = [], create = [], update = [], was = [], remove = [];
  for (const map of readMaps(source)) {
    const levels = levelsOf(source, map), adopt = planAdopt(source, map, levels);
    tiles.push(...adopt.go);
    tilesBack.push(...adopt.back);
    const flags = new Map(adopt.go.map((u) => [u._id, u.flags]));
    for (const [i, l] of levels.entries()) {
      const own = source.regions.filter((r) => { const f = readMapFlag(r); return f?.kind === "surface" && f.levelId === l.id; });
      // An imported floor has its surface, and so has the ground over a cellar.
      if (!i || l.role === "ground" || own.some((r) => !readMapFlag(r).auto)) continue;
      const pictures = source.tiles.filter((t) => { const f = readMapFlag(flags.has(t._id) ? { flags: flags.get(t._id) } : t); return f?.kind === "picture" && f.levelId === l.id && !t.hidden && t.texture?.src; });
      const under = l.source.background?.src ? [{ texture: { src: l.source.background.src }, ...rect }] : [];
      const all = [...under, ...pictures], have = own[0], n = readMapFlag(have)?.traps ?? 0;
      const key = JSON.stringify(all.map((t) => [readMapFlag(t)?.cut?.src ?? t.texture.src, t.x, t.y, t.width, t.height, t.rotation ?? 0, t.texture.scaleX ?? 1, t.texture.scaleY ?? 1, t.texture.anchorX ?? 0, t.texture.anchorY ?? 0]));
      if (have && readMapFlag(have).key === key) continue;
      const shapes = [];
      // Holes of one picture are cut before the next is laid over them.
      for (const t of all) for (const o of await outlineOf(readMapFlag(t)?.cut?.src ?? t.texture.src)) shapes.push({ type: "polygon", points: onTile(t, o.points), hole: o.hole });
      if (!shapes.length) { if (have) remove.push(have); continue; }
      if (have) {
        update.push({ _id: have._id, shapes: [...shapes, ...(n ? have.shapes.slice(-n) : [])], flags: { buxaframework: { mapping: { key } } } });
        was.push({ _id: have._id, shapes: have.shapes, flags: { buxaframework: { mapping: { key: readMapFlag(have).key } } } });
      } else {
        create.push(surfaceData({ id: newId(), name: l.name, levels: levels.map((x) => x.id), bottom: levels[0].bottom, top: l.bottom, shapes, flags: mapFlag("surface", { mapId: map.id, levelId: l.id, source: "hand", auto: true, key }) }));
      }
    }
  }
  const op = (action, documentName, k, list) => (list.length ? [{ action, documentName, [k]: list }] : []);
  const go = [...op("update", "Tile", "updates", tiles), ...op("delete", "Region", "ids", remove.map((r) => r._id)), ...op("create", "Region", "data", create), ...op("update", "Region", "updates", update)];
  if (!go.length) return null;
  return { steps: [{ ops: go }], back: [{ ops: [...op("update", "Region", "updates", was), ...op("delete", "Region", "ids", create.map((r) => r._id)), ...op("create", "Region", "data", remove), ...op("update", "Tile", "updates", tilesBack)] }] };
}
/** Could a tile matter to a floor? Asked for every tile that changes, so it only looks at the tile. */
export const mayBeFloor = (t) => { const f = readMapFlag(t); return !f || f.kind === "picture"; };
