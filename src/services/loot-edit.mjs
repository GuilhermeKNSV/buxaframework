import { contentMark, editedRecord, isStorage, withLook } from "../core/loot/floor.mjs";
import { clampInside, makeRecord, readLoot } from "../core/loot/records.mjs";

/**
 * The map editor's edits of ground items (plan decisions 18 and 19), GM only: many at once, in one write, with everything its
 * undo needs in the answer. An undo puts back only what the edit changed, so what players did meanwhile stays.
 * payload: { sceneId, create: [{ id, itemUuid, x, y, level, pinned, scale, rot } | { id, record }], update: [{ id, ...change }],
 *            remove: [id], marks?: { [id]: mark } } — with marks, a thing whose contents changed since is not removed.
 * → { marks: { [id]: mark } of what was made, taken: { [id]: record } of what was removed }
 */
export function createLootEdit({ lootOf, writeLoot, reject, F, now, dataOf }) {
  const ID = /^[a-zA-Z0-9]{1,32}$/, LIMIT = 500;
  const list = (v) => (Array.isArray(v) ? v.slice(0, LIMIT).filter((x) => x) : []);
  const levelsOf = (scene) => ({ has: (id) => Boolean(scene.levels?.has?.(id)) });

  return async function handleEdit({ payload, senderId }) {
    const user = F.user(senderId);
    if (!user?.isGM) reject("not-allowed");
    const scene = F.scene(payload.sceneId) ?? reject("no-scene");
    lootOf(scene);
    const grid = F.grid(scene), levels = levelsOf(scene), marks = {}, taken = {}, made = [];
    for (const c of list(payload.create)) {
      if (!ID.test(c.id ?? "")) reject("bad-point");
      if (c.record) {
        const { loot, problem } = readLoot({ schemaVersion: 1, rev: 0, items: { [c.id]: c.record } });
        if (problem) reject("bad-point");
        made.push(loot.items[c.id]);
        continue;
      }
      if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) reject("bad-point");
      const source = await F.actor(c.itemUuid);
      if (source?.documentName !== undefined && source.documentName !== "Item") reject("not-allowed");
      if (!source?.testUserPermission(user, "OBSERVER")) reject("not-allowed");
      const plain = dataOf(source), data = withLook(plain, c) ?? plain;
      const rec = makeRecord({ id: c.id, data, quantity: data.system?.quantity ?? 1, point: clampInside(c, grid.size, grid.rect), size: grid.size, origin: source.uuid, at: now(), level: levels.has(c.level) ? c.level : null });
      if (c.pinned === true && isStorage(data)) rec.pinned = true;
      made.push(rec);
    }
    await writeLoot(scene, (l) => {
      const items = { ...l.items };
      for (const id of list(payload.remove)) {
        const rec = items[id];
        if (!rec) continue;
        if (payload.marks && payload.marks[id] !== contentMark(rec)) reject("changed");
        taken[id] = rec;
        delete items[id];
      }
      for (const u of list(payload.update)) if (items[u.id]) items[u.id] = editedRecord(items[u.id], u, { rect: grid.rect, levels }) ?? reject("not-a-bag");
      for (const rec of made) { if (items[rec.id]) reject("changed"); items[rec.id] = rec; marks[rec.id] = contentMark(rec); }
      return { ...l, items };
    }, "loot-edit");
    return { marks, taken };
  };
}
