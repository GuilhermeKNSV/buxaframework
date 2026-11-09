/**
 * Equipment state of an actor (spec equipment R5, R9, R10, R38; invariants I1, I6). Pure: reading never moves,
 * repairs or writes anything.
 *
 * items: [{ id, name, equip: { any, types } | null, grants: { cells, unlocks }, level }]   (equipModelOf + id/name)
 * placements: readPlacements() — equip { itemId: { slot, pos } }, active { slotId: pos }
 * ctx: { level } — the actor's level, for level requirements
 *
 * Returns { slots: Map(slotId → view), worn: Set(itemIds in any equipment position), equipped: Set(active, usable,
 *   still qualifying), recovery: [{ id, slot, reason }], bonus: cells granted, unlocked: Set(slotIds) }.
 */
export function readEquipment(layout, items, placements, ctx = {}) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const slotDefs = new Map(layout.slots.map((s) => [s.id, s]));
  const equip = placements.equip ?? {};
  const active = placements.active ?? {};
  const worn = new Set();
  const recovery = [];
  const positions = new Map(layout.slots.map((s) => [s.id, Array(s.capacity).fill(null)]));

  // Who sits where. Ids sorted so a clash always resolves the same way.
  for (const id of Object.keys(equip).sort()) {
    const item = byId.get(id);
    if (!item) continue;
    const p = equip[id];
    const def = slotDefs.get(p?.slot);
    worn.add(id);
    if (!def) { recovery.push({ id, slot: p?.slot ?? null, reason: "no-slot" }); continue; }
    if (!(Number.isInteger(p.pos) && p.pos >= 0)) { recovery.push({ id, slot: def.id, reason: "bad-position" }); continue; }
    if (p.pos >= def.capacity) { recovery.push({ id, slot: def.id, reason: "capacity" }); continue; }
    const list = positions.get(def.id);
    if (list[p.pos]) { recovery.push({ id, slot: def.id, reason: "taken" }); continue; }
    list[p.pos] = id;
  }

  const activeOf = (def) => {
    const a = active[def.id];
    return Number.isInteger(a) && a >= 0 && a < def.capacity ? a : 0;
  };
  const qualifies = (item, def) => qualify(item, def, ctx).ok;

  // Hidden slots are usable only while an active, qualifying item unlocks them; unlocks can chain (fixed point).
  const unlocked = new Set();
  let changed = true;
  while (changed) {
    changed = false;
    for (const def of layout.slots) {
      if (def.hidden && !unlocked.has(def.id)) continue;
      const id = positions.get(def.id)[activeOf(def)];
      const item = id && byId.get(id);
      if (!item || !qualifies(item, def)) continue;
      for (const u of item.grants?.unlocks ?? []) if (!unlocked.has(u)) { unlocked.add(u); changed = true; }
    }
  }

  const equipped = new Set();
  const slots = new Map();
  let bonus = 0;
  for (const def of layout.slots) {
    const usable = !def.hidden || unlocked.has(def.id);
    const act = activeOf(def);
    const list = positions.get(def.id);
    for (let pos = 0; pos < list.length; pos++) {
      const id = list[pos];
      if (!id) continue;
      if (!usable) { recovery.push({ id, slot: def.id, reason: "locked" }); continue; }
      const q = qualify(byId.get(id), def, ctx);
      if (!q.ok) { recovery.push({ id, slot: def.id, reason: q.reason }); continue; }
      if (pos === act) { equipped.add(id); bonus += byId.get(id).grants?.cells ?? 0; }
    }
    slots.set(def.id, { def, usable, active: act, positions: list.map((id) => (id && usable && qualify(byId.get(id), def, ctx).ok ? id : null)) });
  }
  return { slots, worn, equipped, recovery, bonus, unlocked };
}

/** May this item sit in this slot? (R4) Type, then the level requirement. */
export function qualify(item, def, ctx = {}) {
  if (!item?.equip) return { ok: false, reason: "not-equippable" };
  if (!item.equip.any && !item.equip.types.includes(def.type)) return { ok: false, reason: "wrong-type" };
  if (item.level > 0 && Number.isInteger(ctx.level) && ctx.level < item.level) return { ok: false, reason: "level", need: item.level };
  return { ok: true };
}

/** Ids whose native equipped flag differs from the effective equipment state (invariant I11). */
export function equippedDrift(items, state) {
  return items.filter((i) => Boolean(i.nativeEquipped) !== state.equipped.has(i.id)).map((i) => ({ id: i.id, equipped: state.equipped.has(i.id) }));
}
