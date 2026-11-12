/**
 * Packed bag contents (M6; storage R15, R17): a bag that is not on an actor (on the ground, in a transfer) carries
 * what is inside it in its own item data, flag `bagContents` = [{ id, place: { bag, comp, x, y, rot }, data }].
 * place.bag is "__outer__" for things directly in this bag, or the id of another packed entry (a bag in the bag).
 * Pure: these turn one packed list into another; nothing is lost or duplicated.
 */
export const OUTER = "__outer__";

/** Every entry inside `rootId` (any depth). Bounded against broken data. */
export function subtree(packed, rootId) {
  const out = [];
  const seen = new Set([rootId]);
  const queue = [rootId];
  while (queue.length && out.length < 10000) {
    const b = queue.shift();
    for (const c of packed) if (c.place?.bag === b && !seen.has(c.id)) { seen.add(c.id); out.push(c); queue.push(c.id); }
  }
  return out;
}

/**
 * Take one entry (with everything inside it) out of the list. Its contents travel in its own data, re-rooted.
 * → { ok, data, rest } | { ok: false, reason: "gone" }
 */
export function extractEntry(packed, entryId) {
  const entry = packed.find((c) => c.id === entryId);
  if (!entry) return { ok: false, reason: "gone" };
  const inner = subtree(packed, entryId);
  const leaving = new Set([entryId, ...inner.map((c) => c.id)]);
  const data = structuredClone(entry.data);
  if (inner.length) {
    const flags = { ...(data.flags ?? {}) };
    flags.buxaframework = { ...(flags.buxaframework ?? {}), bagContents: inner.map((c) => ({ ...c, place: { ...c.place, bag: c.place.bag === entryId ? OUTER : c.place.bag } })) };
    data.flags = flags;
  }
  return { ok: true, data, rest: packed.filter((c) => !leaving.has(c.id)) };
}

/**
 * Put item data into the list at `place` (place.bag OUTER or a packed bag id). The item's own packed contents are
 * unpacked into the list under new ids (newId()), so ids from another bag never clash.
 * → { packed, id }
 */
export function insertEntry(packed, data, place, newId) {
  const id = newId();
  const own = structuredClone(data);
  const inner = Array.isArray(own.flags?.buxaframework?.bagContents) ? own.flags.buxaframework.bagContents : [];
  if (own.flags?.buxaframework) { own.flags.buxaframework = { ...own.flags.buxaframework }; delete own.flags.buxaframework.bagContents; }
  delete own._id;
  const ids = new Map(inner.map((c) => [c.id, newId()]));
  const moved = inner.map((c) => ({ ...c, id: ids.get(c.id), place: { ...c.place, bag: c.place.bag === OUTER ? id : (ids.get(c.place.bag) ?? id) } }));
  return { packed: [...packed, { id, place, data: own }, ...moved], id };
}

/** Move an entry to another place in the same bag (and, when the plan swapped, the other one). */
export function moveEntries(packed, places) {
  return packed.map((c) => (places[c.id] ? { ...c, place: { ...places[c.id] } } : c));
}

/** The packed list of item data ([] when it holds nothing). */
export const packedOf = (data) => (Array.isArray(data?.flags?.buxaframework?.bagContents) ? data.flags.buxaframework.bagContents : []);

/** Item data with a new packed list. */
export function withPacked(data, packed) {
  const out = { ...data, flags: { ...(data.flags ?? {}), buxaframework: { ...(data.flags?.buxaframework ?? {}) } } };
  if (packed.length) out.flags.buxaframework.bagContents = packed;
  else delete out.flags.buxaframework.bagContents;
  return out;
}
