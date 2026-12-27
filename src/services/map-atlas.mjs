import { atlasScene, blankSource, carryScene, newIds, planBring, planFlat } from "../core/mapping/atlas.mjs";
import { readMaps } from "../core/mapping/build.mjs";

/**
 * Puts scenes together into an atlas (GM only). The scenes brought in stay as they are: the atlas gets copies.
 * deps: { env, gateway, edit (services/map-edit) }
 */
export function createMapAtlas({ env, gateway, edit }) {
  const newId = () => env.foundry.utils.randomID();
  const must = (res) => { if (!res.ok || res.cancelled) throw res.error ?? new Error(res.reason ?? "write-failed"); };
  const corner = (scene) => { const d = scene.getDimensions(); return { x: d.sceneX, y: d.sceneY }; };
  const plain = (scene) => env.foundry.utils.deepClone(scene.toObject?.() ?? scene._source);

  /**
   * Gets a scene ready for more maps. Nothing on it looks different: the empty border around it goes (Foundry moves every
   * object along), its level pictures become tiles, and it is a map Buxa knows.
   */
  async function prepare(scene) {
    if (!env.game.user?.isGM) throw new Error("not-allowed");
    if (scene.padding) {
      const was = corner(scene);
      must(await gateway.update(scene, { padding: 0 }, { context: { action: "map-atlas" }, options: { autoReposition: true } }));
      await edit.settle(scene);
      const now = corner(scene);
      await edit.shift(scene, { x: now.x - was.x, y: now.y - was.y });
    }
    const list = await edit.maps(scene);
    const flat = planFlat(scene._source, { origin: corner(scene), newId });
    if (flat) await edit.run(scene, flat);
    await edit.ownButtons(scene, list[0].id);
    return edit.read(scene);
  }

  /** Characters stay where they are: only monsters and props come along. */
  const keeper = (scene) => (t) => !scene.tokens.get(t._id)?.actor?.hasPlayerOwner;
  const carry = (sources, ids, to) => {
    const out = [], names = [...to.names];
    let sort = to.sort;
    for (const { source, from, keepToken } of sources) {
      const c = carryScene({ source, from, ids, keepToken, newId, to: { ...to, names, sort } });
      names.push(...c.maps.map((m) => m.name));
      sort += c.levels.length;
      out.push(c);
    }
    return out;
  };
  const read = (scenes) => scenes.map((s) => ({ source: plain(s), from: corner(s), keepToken: keeper(s) }));

  async function plan(scene, sources) {
    const maps = await prepare(scene), source = plain(scene), origin = corner(scene), ids = newIds(sources.map((s) => s.source), newId);
    const sort = Math.max(0, ...source.levels.map((l) => (l.sort ?? 0) + 1));
    return planBring({ source, origin, ids, newId, carried: carry(sources, ids, { id: scene.id, size: source.grid.size, ...origin, sort, names: maps.map((m) => m.name) }) });
  }
  /** → an edit the map editor can run and undo: { level, mapId, steps, back } */
  const bring = (scene, scenes) => plan(scene, read(scenes.filter((s) => s !== scene)));
  /** width, height: in squares */
  const blank = (scene, { name, width, height }) => {
    const size = scene.grid.size, source = blankSource({ id: newId(), levelId: newId(), name, width: width * size, height: height * size, size });
    return plan(scene, [{ source, from: { x: 0, y: 0 }, keepToken: () => true }]);
  };

  /** A new scene holding copies of these ones. → the scene */
  async function create(name, scenes) {
    if (!env.game.user?.isGM || !scenes.length) throw new Error("not-allowed");
    // The first scene sets the squares, the light and the fog.
    const id = newId(), sources = read(scenes), s = sources[0].source, ids = newIds(sources.map((x) => x.source), newId);
    const carried = carry(sources, ids, { id, size: s.grid.size, x: 0, y: 0, sort: 0, names: [] });
    const base = { grid: s.grid, tokenVision: s.tokenVision, fog: { mode: s.fog?.mode ?? 1 }, environment: s.environment, folder: s.folder ?? null, thumb: s.thumb ?? null, ownership: s.ownership };
    const made = await env.Scene.implementation.create(atlasScene({ id, name, first: carried[0], base, newId }), { keepId: true });
    if (!made) throw new Error("cancelled");
    try {
      const [first, ...rest] = carried;
      if (first.loot.length) await edit.run(made, [{ loot: { create: first.loot.map((r) => ({ id: r.id, record: r })) } }]);
      if (first.buttons.length) await edit.run(made, [{ buttons: { add: first.buttons, shops: first.shops } }]);
      if (rest.length) await edit.run(made, planBring({ source: plain(made), carried: rest, newId }).steps);
    } catch (error) { await made.delete(); throw error; }
    return made;
  }

  return { prepare, bring, blank, create, maps: (scene) => readMaps(scene._source) };
}
