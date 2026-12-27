import { SHOP_VERSION } from "../core/economy/button-shop.mjs";
import { BUTTON_VERSION } from "../core/scene/buttons.mjs";
import { MAPPING_VERSION, readMaps } from "../core/mapping/build.mjs";

/**
 * Carries out the edits of the map editor (GM only) and makes a plain scene a map Buxa knows.
 * deps: { env, gateway, loot }
 */
export function createMapEdit({ env, gateway, loot }) {
  const must = (res) => { if (!res.ok || res.cancelled) throw res.error ?? new Error(res.reason ?? "write-failed"); };
  /** list: maps as readMaps gives them; { id, gone: true } takes one away. */
  const saveMaps = async (scene, list) => must(await gateway.updateFlag(scene, "mapping", (cur) => {
    const maps = { ...cur?.maps };
    for (const { id, gone, ...map } of list) if (gone) delete maps[id]; else maps[id] = map;
    return { ...cur, schemaVersion: MAPPING_VERSION, maps };
  }, { context: { action: "map-edit" } }));
  const saveMap = async (scene, { id, ...map }) => must(await gateway.updateFlag(scene, "mapping", (cur) => ({ ...cur, schemaVersion: MAPPING_VERSION, maps: { ...cur?.maps, [id]: map } }), { context: { action: "map-edit" } }));

  /** Ground items (core/mapping/things): what the edit made and took is kept in the step's own box, for its undo and redo. */
  async function items(scene, { create = [], update = [], remove = [], box = {}, own = false }) {
    // The GM side takes 500 at a time.
    if (create.length > 400 || remove.length > 400) {
      for (let i = 0; i < Math.max(create.length, remove.length); i += 400) await items(scene, { create: create.slice(i, i + 400), update: i ? [] : update, remove: remove.slice(i, i + 400), box, own });
      return;
    }
    const res = await loot.edit({ sceneId: scene.id, create: create.map((c) => (box[c.id]?.record ? { id: c.id, record: box[c.id].record } : c)).filter((c) => c.record || c.itemUuid), update, remove, ...(own ? { marks: Object.fromEntries(remove.map((id) => [id, box[id]?.mark])) } : {}) });
    if (!res.ok) throw new Error(res.reason);
    for (const [id, record] of Object.entries(res.taken ?? {})) box[id] = { ...box[id], record };
    for (const [id, mark] of Object.entries(res.marks ?? {})) box[id] = { ...box[id], mark };
  }

  /** Map buttons with their shops: { add: [button], shops: { [id]: shop } } | { remove: [id] } */
  async function buttons(scene, { add = [], remove = [], shops = {} }) {
    const save = async (key, fn) => must(await gateway.updateFlag(scene, key, fn, { context: { action: "map-edit" } }));
    await save("buttons", (cur) => ({ schemaVersion: BUTTON_VERSION, list: [...(cur?.list ?? []).filter((b) => !remove.includes(b.id)), ...add] }));
    const sold = scene._source.flags?.buxaframework?.shops;
    if (Object.keys(shops).length || remove.some((id) => sold?.byButton?.[id])) await save("shops", (cur) => ({ schemaVersion: SHOP_VERSION, ...cur, byButton: { ...Object.fromEntries(Object.entries(cur?.byButton ?? {}).filter(([id]) => !remove.includes(id))), ...shops } }));
  }
  /** Buttons that belong to no map yet belong to this one. */
  async function ownButtons(scene, mapId) {
    const list = scene._source.flags?.buxaframework?.buttons?.list ?? [];
    if (list.some((b) => !b.map)) must(await gateway.updateFlag(scene, "buttons", (cur) => ({ ...cur, list: cur.list.map((b) => (b.map ? b : { ...b, map: mapId })) }), { context: { action: "map-edit" } }));
  }
  /** Foundry moved its own objects; what Buxa keeps on the scene goes along. */
  async function shift(scene, { x, y }) {
    if (!x && !y) return;
    const f = scene._source.flags?.buxaframework ?? {};
    if (Object.keys(f.loot?.items ?? {}).length) must(await gateway.updateFlag(scene, "loot", (cur) => ({ ...cur, items: Object.fromEntries(Object.entries(cur.items).map(([id, r]) => [id, { ...r, x: r.x + x, y: r.y + y }])) }), { context: { action: "map-edit" } }));
    if (f.buttons?.list?.length) must(await gateway.updateFlag(scene, "buttons", (cur) => ({ ...cur, list: cur.list.map((b) => ({ ...b, x: b.x + x, y: b.y + y })) }), { context: { action: "map-edit" } }));
  }

  /** A new size draws the whole canvas again: nothing may be placed on it meanwhile. */
  async function settle(scene) {
    for (const end = Date.now() + 15000; env.canvas?.loading && env.canvas.scene === scene && Date.now() < end;) await new Promise((done) => env.setTimeout(done, 40));
  }

  /** An undo passes over what somebody deleted since. */
  function there(scene, o) {
    const list = o.action === "create" ? null : scene.getEmbeddedCollection?.(o.documentName);
    if (!list) return o;
    return o.action === "delete" ? { ...o, ids: o.ids.filter((id) => list.has(id)) } : { ...o, updates: o.updates.filter((u) => list.has(u._id)) };
  }
  /** A floor never goes from under a token: checked before anything is written. */
  function left(scene, steps) {
    const ops = steps.flatMap((s) => s.ops ?? []).filter((o) => o.action === "delete"), idsOf = (n) => new Set(ops.filter((o) => o.documentName === n).flatMap((o) => o.ids));
    const floors = idsOf("Level"), tokens = idsOf("Token"), stay = floors.size ? (scene._source.tokens ?? []).filter((t) => floors.has(t.level) && !tokens.has(t._id)) : [];
    if (stay.length) throw Object.assign(new Error("tokens-there"), { refused: true, n: stay.length, name: scene.levels.get(stay[0].level)?.name ?? "" });
  }

  /** steps: see core/mapping/levels.mjs */
  async function run(scene, steps) {
    if (!env.game.user?.isGM) throw new Error("not-allowed");
    left(scene, steps);
    for (const s of steps) {
      if (s.map) await saveMap(scene, s.map);
      if (s.maps) await saveMaps(scene, s.maps);
      if (s.scene) { await setScene(scene, s.scene); await settle(scene); }
      if (s.loot) await items(scene, s.loot);
      if (s.buttons) await buttons(scene, s.buttons);
      const ops = (s.ops ?? []).map((o) => there(scene, o)).filter((o) => (o.data ?? o.updates ?? o.ids).length)
        .map((o) => ({ ...o, parent: scene, ...(o.action === "create" ? { keepId: true, data: env.foundry.utils.deepClone(o.data) } : {}), ...(o.documentName === "Level" ? { buxaMapping: true } : {}) }));
      if (ops.length) await env.foundry.documents.modifyBatch(ops);
    }
  }

  /** The scene's maps; a scene that has none becomes one map of the levels it has. Only a flag: nothing is drawn again. */
  async function maps(scene) {
    const list = readMaps(scene._source);
    if (list.length) return list;
    const map = { id: env.foundry.utils.randomID(), name: scene.name, levels: scene.levels.map((l) => l.id), ground: scene.initialLevel?.id ?? scene.firstLevel?.id, ceiling: null, width: scene.width, height: scene.height, sort: 0 };
    await saveMap(scene, map);
    return readMaps(scene._source);
  }

  const setScene = async (scene, changes) => must(await gateway.update(scene, changes, { context: { action: "map-edit" } }));
  return { run, maps, saveMap, setScene, shift, settle, ownButtons, read: (scene) => readMaps(scene._source) };
}
