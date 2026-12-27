import { countPlan, readMapFile } from "../core/mapping/parse.mjs";
import { MAPPING_VERSION, buildMap, buildScene, handChanged, mapFlag, planReimport, readMapFlag, readMaps } from "../core/mapping/build.mjs";

/**
 * Creates scenes from map files (plan step 4). GM only: everything here is world data the GM may write.
 * A new scene is one single create, so it is either all there or not there. Into an existing scene the levels come first
 * (other objects point at them), then everything else in one all-or-nothing batch; a failure takes the levels back.
 * deps: { env, gateway, transaction, pictures (map-pictures), refit(scene) (map-traps: trapdoors cut the new pictures again),
 *         prepare(scene) (map-atlas: gets a scene ready for one more map) }
 */
export function createMapImport({ env, gateway, transaction, pictures, refit = async () => {}, prepare = async () => {} }) {
  const newId = () => env.foundry.utils.randomID();
  const src = (scene, name) => scene._source[name] ?? [];

  async function readFile(file) {
    let data;
    try { data = JSON.parse(await file.text()); } catch { data = null; }
    return readMapFile(data, file.name);
  }

  async function storePictures(plan, mapId, onProgress) {
    const withPicture = plan.levels.filter((l) => l.picture);
    const dir = await pictures.folder(`${mapId}-${Date.now().toString(36)}`);
    const out = {};
    for (const [i, l] of withPicture.entries()) {
      onProgress?.({ done: i, total: withPicture.length, level: l.name });
      out[l.key] = await pictures.level(l.picture, { dir, name: `level-${plan.levels.indexOf(l) + 1}`, size: plan });
    }
    onProgress?.({ done: withPicture.length, total: withPicture.length, level: null });
    const ground = plan.levels.find((l) => l.role === "ground" && l.picture) ?? withPicture[0];
    const thumb = await pictures.thumb(ground.picture, dir, out[ground.key], plan).catch(() => null);
    return { out, thumb };
  }

  const reportOf = (plan, stored, extra = {}) => {
    const list = Object.entries(stored);
    return {
      name: plan.name, rows: countPlan(plan), notes: plan.notes, stairs: plan.stairs.length, width: plan.width, height: plan.height,
      cut: list.filter(([, p]) => !p.whole && p.pieces.length > 1).map(([k, p]) => ({ level: plan.levels.find((l) => l.key === k).name, n: p.pieces.length })),
      lossy: list.some(([, p]) => !p.lossless), memory: list.reduce((s, [, p]) => s + p.memory, 0), ...extra
    };
  };

  const GROUPS = [["tiles", "Tile"], ["walls", "Wall"], ["lights", "AmbientLight"], ["regions", "Region"]];
  const batch = (ops) => env.foundry.documents.modifyBatch(ops);

  /** Maps that became smaller than their scene get a closed edge. */
  function missingEdges(scene, size) {
    const closed = new Set(src(scene, "walls").map(readMapFlag).filter((f) => f?.kind === "edge").map((f) => f.mapId));
    return readMaps(scene._source).filter((m) => !closed.has(m.id) && (m.width < size.width || m.height < size.height)).flatMap((m) => {
      const W = m.width, H = m.height;
      return [[0, 0, W, 0], [W, 0, W, H], [W, H, 0, H], [0, H, 0, 0]].map((c) => ({ c, levels: m.levels.filter((id) => scene.levels.has(id)), flags: mapFlag("edge", { mapId: m.id }) }));
    });
  }

  const saveMap = (scene, mapId, map) => gateway.updateFlag(scene, "mapping", (cur) => ({ ...cur, schemaVersion: MAPPING_VERSION, maps: { ...cur?.maps, [mapId]: { ...cur?.maps?.[mapId], ...map } } }), { context: { action: "map-import" } });
  const must = (res) => { if (!res.ok || res.cancelled) throw res.error ?? new Error(res.reason ?? "write-failed"); };

  /**
   * plan: from readFile · where: "new" | "add" | "replace" · scene, mapId: for add / replace · keep: hand changes stay (replace)
   * → { ok, scene, report } or { ok: false, error }
   */
  async function run({ plan, where = "new", scene = null, mapId = null, keep = true, folder = null, onProgress = null }) {
    if (!env.game.user?.isGM) return { ok: false, error: new Error("not-allowed") };
    const id = where === "replace" ? mapId : newId();
    const importId = newId();
    try {
      const old = where === "replace" ? readMaps(scene._source).find((m) => m.id === id) : null;
      if (where === "replace" && !old) throw new Error("no-map");
      if (where === "add") await prepare(scene);
      const { out, thumb } = await storePictures(plan, id, onProgress);
      if (where === "new") {
        const ids = { mapId: id, importId, levels: Object.fromEntries(plan.levels.map((l) => [l.key, newId()])) };
        const made = await env.Scene.implementation.create(buildScene(plan, buildMap({ plan, newId, pictures: out, ids }), { folder, thumb }));
        if (!made) throw new Error("cancelled");
        return { ok: true, scene: made, mapId: id, report: reportOf(plan, out) };
      }

      // The same floor keeps its level, so tokens, fog and hand-made objects on it stay where they are.
      const mine = old ? scene.levels.contents.filter((l) => old.levels.includes(l.id)) : [];
      const stepOf = (l) => readMapFlag(l._source)?.step;
      const ids = { mapId: id, importId, levels: Object.fromEntries(plan.levels.map((l) => [l.key, mine.find((m) => stepOf(m) === l.step && (readMapFlag(m._source)?.role === "ceiling") === (l.role === "ceiling"))?.id ?? newId()])) };
      const size = { width: Math.max(scene.width, plan.width), height: Math.max(scene.height, plan.height) };
      const sort = old?.sort ?? Math.max(0, ...scene.levels.contents.map((l) => l.sort + 1), 0);
      const built = buildMap({ plan, newId, pictures: out, ids, sort, size });
      const have = Object.fromEntries(GROUPS.map(([k]) => [k, src(scene, k)]));
      const diff = old ? planReimport(have, built, id, { keep }) : { remove: {}, create: built, changed: 0 };
      const fresh = built.levels.filter((l) => !scene.levels.has(l._id));
      const kept = built.levels.filter((l) => scene.levels.has(l._id)).map(({ name: _n, flags: _f, background: _b, sort: _s, visibility, ...l }) => ({ ...l, visibility: { levels: [...new Set([...visibility.levels, ...mine.filter((m) => !built.map.levels.includes(m.id) && m.id !== l._id && m.elevation.bottom < l.elevation.bottom).map((m) => m.id)])] } }));
      const res = await transaction("map-import", [
        { name: "levels", run: () => (fresh.length ? scene.createEmbeddedDocuments("Level", fresh, { keepId: true }) : []), undo: async () => { await scene.deleteEmbeddedDocuments("Level", fresh.map((l) => l._id).filter((x) => scene.levels.has(x)), { buxaMapping: true }); } },
        { name: "size", run: async () => { const was = { width: scene.width, height: scene.height }; if (was.width !== size.width || was.height !== size.height) must(await gateway.update(scene, size, { context: { action: "map-import" } })); return was; }, undo: async (_c, was) => { await gateway.update(scene, was, { context: { action: "map-import-undo" } }); } },
        { name: "map", run: async () => {
          must(await saveMap(scene, id, old ? { levels: [...new Set([...built.map.levels, ...old.levels])], ground: built.map.ground, ceiling: built.map.ceiling ?? old.ceiling, width: plan.width, height: plan.height } : built.map));
        }, undo: async () => { await gateway.updateFlag(scene, "mapping", (cur) => { const maps = { ...cur.maps }; if (old) { const { id: _id, ...rest } = old; maps[id] = rest; } else delete maps[id]; return { ...cur, maps }; }); } },
        { name: "objects", run: () => {
          const ops = [];
          for (const [k, documentName] of GROUPS) if (diff.remove[k]?.length) ops.push({ action: "delete", documentName, parent: scene, ids: diff.remove[k] });
          if (kept.length) ops.push({ action: "update", documentName: "Level", parent: scene, updates: kept });
          for (const [k, documentName] of GROUPS) {
            const data = k === "walls" ? [...diff.create.walls, ...missingEdges(scene, size).filter((e) => readMapFlag(e).mapId !== id)] : diff.create[k];
            if (data.length) ops.push({ action: "create", documentName, parent: scene, data, ...(k === "regions" ? { keepId: true } : {}) });
          }
          return batch(ops);
        } }
      ]);
      if (!res.ok) throw res.error;
      if (old) await refit(scene).catch((error) => env.console?.error?.("Buxa | trapdoors", error));
      return { ok: true, scene, mapId: id, report: reportOf(plan, out, { kept: old && keep ? diff.changed : 0 }) };
    } catch (error) { return { ok: false, error }; }
  }

  /** An empty map: Ground and Ceiling, nothing on them. width, height: in squares. */
  async function blank({ name, width, height, size = 150, folder = null }) {
    const w = Math.round(width * size), h = Math.round(height * size);
    const level = (key, role, step, bottom, sees) => ({ key, name: key, role, step, bottom, top: bottom + 10, sees, picture: null });
    const plan = { name, width: w, height: h, grid: { size, distance: 5, units: "ft" }, darkness: 0, globalLight: true, walls: [], lights: [], stairs: [], notes: [], levels: [level("Ground", "ground", 0, 0, ["Ceiling"]), level("Ceiling", "ceiling", 1, 10, ["Ground"])] };
    const ids = { mapId: newId(), importId: null, levels: { Ground: newId(), Ceiling: newId() } };
    const data = buildScene(plan, buildMap({ plan, newId, pictures: {}, ids }), { folder });
    data.levels[0].background.color = "#3a3f36";
    return env.Scene.implementation.create(data);
  }

  /** How many things of a map were changed by hand since its import. */
  const changedIn = (scene, mapId) => Object.values(handChanged(Object.fromEntries(GROUPS.map(([k]) => [k, src(scene, k)])), mapId)).reduce((s, l) => s + l.length, 0);
  /** Things on the map's levels that no import made. */
  function byHand(scene, mapId) {
    const levels = new Set(readMaps(scene._source).find((m) => m.id === mapId)?.levels ?? []);
    return GROUPS.reduce((s, [k]) => s + src(scene, k).filter((d) => (d.levels ?? []).some((l) => levels.has(l)) && readMapFlag(d)?.source !== "import" && readMapFlag(d)?.kind !== "lid").length, 0);
  }

  return { readFile, run, blank, changedIn, byHand, maps: (scene) => (scene ? readMaps(scene._source) : []) };
}
