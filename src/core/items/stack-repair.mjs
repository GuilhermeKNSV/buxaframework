/**
 * Repair for stack keys shared by different world items (owner 2026-12-05). Pure.
 *
 * Only items with the same stack key stack together. Edit many used to give every item it made stackable the first
 * item's key, so different items (an iron ingot and a wood plank) merged into one stack. Here every world item gets a
 * key of its own again: in each group of world items that share a key the oldest keeps it and each other one gets a
 * new key; the copies made from a re-keyed world item (flag `origin`) follow it.
 *
 * world:  [{ uuid, key, created }]       world items that have a stack key
 * copies: [{ uuid, key, origin }]        items inside actors that have a stack key (origin: their world item's uuid)
 * newKey(): a fresh key
 * → { world: [{ uuid, key }], copies: [{ uuid, key }] }
 */
export function planStackRepair(world, copies, newKey) {
  const groups = new Map();
  for (const w of world) if (w.key) groups.set(w.key, [...(groups.get(w.key) ?? []), w]);
  const out = { world: [], copies: [] };
  const moved = new Map();
  for (const [key, list] of groups) {
    if (list.length < 2) continue;
    const [, ...rest] = [...list].sort((a, b) => (a.created ?? 0) - (b.created ?? 0) || String(a.uuid).localeCompare(String(b.uuid)));
    for (const w of rest) {
      const k = newKey();
      out.world.push({ uuid: w.uuid, key: k });
      moved.set(w.uuid, { from: key, to: k });
    }
  }
  for (const c of copies) {
    const m = moved.get(c.origin);
    if (m && c.key === m.from) out.copies.push({ uuid: c.uuid, key: m.to });
  }
  return out;
}
