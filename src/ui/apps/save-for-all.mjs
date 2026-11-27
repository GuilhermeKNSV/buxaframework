import { MODULE_ID } from "../../data/module.mjs";
import { isCopyOf, updateCopyData, rewriteData, countIn, hasOwnChanges } from "../../core/items/save-for-all.mjs";

/**
 * Save for all (owner 2026-11-27, board 83 part 3), GM only. Finds every copy of a world item — inventories (world
 * actors and tokens that are not linked), loot on the map (and bags in it), corpse loot — and writes the new rules,
 * name and picture to each through the write gateway. Each copy keeps its quantity, charges used, place and discovery.
 */

/** Actors whose items count: world actors and every unlinked token's own actor. */
function actorsOf(env) {
  const out = [...(env.game.actors?.contents ?? [])];
  for (const scene of env.game.scenes?.contents ?? []) {
    for (const t of scene.tokens?.contents ?? []) if (!t.actorLink && t.actor) out.push(t.actor);
  }
  return out;
}

/** Where the copies are, for the dialog. → { total, own, world, actors: [names], inventories, map, scenes: [names], corpses } */
export function findCopies(env, uuid, oldRules) {
  const r = { total: 0, own: 0, world: 0, inventories: 0, actors: [], map: 0, scenes: [], corpses: 0 };
  const add = (c) => { r.total += c.n; r.own += c.own; return c.n; };
  for (const actor of actorsOf(env)) {
    let n = 0;
    for (const item of actor.items?.contents ?? []) n += add(countIn(item._source, uuid, oldRules));
    if (n) { r.inventories += n; r.actors.push(actor.name); }
  }
  for (const scene of env.game.scenes?.contents ?? []) {
    let n = 0;
    for (const rec of Object.values(scene._source?.flags?.[MODULE_ID]?.loot?.items ?? {})) n += add(countIn(rec?.data, uuid, oldRules));
    if (n) { r.map += n; r.scenes.push(scene.name); }
    for (const t of scene.tokens?.contents ?? []) {
      for (const e of Object.values(t._source?.flags?.[MODULE_ID]?.kill?.corpse ?? {})) if (!e?.takenBy) r.corpses += add(countIn(e?.item, uuid, oldRules));
    }
  }
  return r;
}

/**
 * Write everything. template: the world item · next: { rules, name, img } · oldRules: its rules before the save.
 * → { ok, changed, failed }
 */
export async function saveForAll({ env, gateway, template, next, oldRules, force }) {
  const uuid = template.uuid;
  let changed = 0;
  let failed = 0;
  const note = (ok, n = 1) => { if (ok) changed += n; else failed += n; };

  // Inventories: each copy is a real item.
  for (const actor of actorsOf(env)) {
    for (const item of actor.items?.contents ?? []) {
      if (!isCopyOf(item._source, uuid)) continue;
      const d = updateCopyData(item._source, next, oldRules, force);
      if (!d) continue;
      const res = await gateway.updateFlag(item, "item", () => d.flags[MODULE_ID].item, { context: { action: "item-save-for-all" } });
      const doc = {};
      if (d.name !== item.name) doc.name = d.name;
      if (d.img !== item.img) doc.img = d.img;
      const res2 = Object.keys(doc).length ? await gateway.update(item, doc, { context: { action: "item-save-for-all" } }) : { ok: true };
      note(res.ok && res2?.ok !== false);
    }
  }
  // Loot on the map (and bags in it): one write per scene, its revision bumped so a pickup in flight re-reads it.
  for (const scene of env.game.scenes?.contents ?? []) {
    // Rewritten inside the write, from the flag as it is then (a pickup or drop meanwhile is never undone).
    const lootNow = (cur) => {
      let n = 0;
      const items = {};
      for (const [id, rec] of Object.entries(cur?.items ?? {})) {
        const r = rewriteData(rec?.data, uuid, next, oldRules, force);
        items[id] = r.count ? { ...rec, data: r.data, name: String(r.data?.name ?? rec.name), img: String(r.data?.img ?? rec.img) } : rec;
        n += r.count;
      }
      return { n, value: n ? { ...cur, rev: (cur?.rev ?? 0) + 1, items } : cur };
    };
    const loot = scene._source?.flags?.[MODULE_ID]?.loot;
    const lootCount = loot?.items ? lootNow(loot).n : 0;
    if (lootCount) {
      const res = await gateway.updateFlag(scene, "loot", (cur) => lootNow(cur).value, { context: { action: "item-save-for-all" } });
      note(res.ok, lootCount);
    }
    // Corpse loot not taken yet.
    const corpseNow = (cur) => {
      let n = 0;
      const corpse = {};
      for (const [k, e] of Object.entries(cur?.corpse ?? {})) {
        const r = e?.takenBy ? { count: 0 } : rewriteData(e?.item, uuid, next, oldRules, force);
        corpse[k] = r.count ? { ...e, item: r.data } : e;
        n += r.count;
      }
      return { n, value: n ? { ...cur, corpse } : cur };
    };
    for (const t of scene.tokens?.contents ?? []) {
      const kill = t._source?.flags?.[MODULE_ID]?.kill;
      const n = kill?.corpse ? corpseNow(kill).n : 0;
      if (!n) continue;
      const res = await gateway.updateFlag(t, "kill", (cur) => corpseNow(cur).value, { context: { action: "item-save-for-all" } });
      note(res.ok, n);
    }
  }
  return { ok: failed === 0, changed, failed };
}

export { hasOwnChanges };
