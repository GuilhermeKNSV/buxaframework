/**
 * Equipment plans (spec equipment R4-R11, R38; invariants I4, I6, I7, I11, I12; ADR 0008). Pure: each returns new
 * placements plus the native `equipped` changes to make in the same transaction, or a typed refusal.
 *
 * ctx: { layout, cfg (inventory config), items, placements, level }
 *   items: inventory models with { id, name, shape, nativeEquipped, equip, grants, level } (see equipModelOf)
 */
import { deepClone } from "../deep.mjs";
import { readBoard } from "../inventory/board.mjs";
import { footprint, cellsFree, normalizeShape } from "../inventory/geometry.mjs";
import { findSpot } from "../inventory/plans.mjs";
import { readEquipment, qualify } from "./state.mjs";

const clone = (p) => ({ ...deepClone(p), cells: { ...p.cells }, slots: { ...p.slots }, equip: { ...(p.equip ?? {}) }, active: { ...(p.active ?? {}) } });

/** Equipment state and the grid it implies (bonus cells, worn items off the grid). */
export function evaluate(ctx, placements) {
  const state = readEquipment(ctx.layout, ctx.items, placements, { level: ctx.level });
  // Items inside a bag are off the grid too (M6); an item whose bag is gone falls back to the grid, never lost.
  const ids = new Set(ctx.items.map((i) => i.id));
  const bagged = Object.entries(placements.bags ?? {}).filter(([id, b]) => ids.has(id) && ids.has(b?.bag) && !placements.equip?.[id]).map(([id]) => id);
  const board = readBoard(ctx.cfg, ctx.items, placements, { bonus: state.bonus, worn: new Set([...state.worn, ...bagged]) });
  return { state, board };
}

/** Finish a plan: refuse if items that were on the grid would fall outside it (R10, I7); list native changes (R7, I11). */
function finish(ctx, before, out, extra = {}) {
  const after = evaluate(ctx, out);
  const wasPlaced = new Set(before.board.placed.map((p) => p.id));
  const lost = after.board.overflow.filter((o) => wasPlaced.has(o.id) && o.reason === "outside");
  if (lost.length) return { ok: false, reason: "grid-shrinks", blockers: lost.map((o) => o.name ?? o.id) };
  return { ok: true, placements: out, sync: syncOf(ctx, before, after), ...extra };
}

const itemOf = (ctx, id) => ctx.items.find((i) => i.id === id) ?? null;

/** Where an item is now: { area: "equip", slot, pos } | { area: "grid", cell | slot } | null. */
function sourceOf(ctx, id) {
  const e = ctx.placements.equip?.[id];
  if (e) return { area: "equip", slot: e.slot, pos: e.pos };
  if (ctx.cfg.mode === "complex" && ctx.placements.cells[id]) return { area: "grid", cell: ctx.placements.cells[id] };
  if (ctx.cfg.mode !== "complex" && Number.isInteger(ctx.placements.slots[id])) return { area: "grid", slot: ctx.placements.slots[id] };
  return null;
}

/** Put an item on the grid at `target` (exact) or the nearest free spot. Returns false when nothing fits. */
function placeOnGrid(ctx, out, item, target) {
  const { board } = evaluate(ctx, out);
  const shape = normalizeShape(item.shape);
  if (target) {
    if (board.mode === "complex") {
      if (cellsFree(board, footprint(shape, target), item.id).ok) { out.cells[item.id] = { x: target.x, y: target.y, rot: target.rot ?? 0 }; return true; }
    } else if (Number.isInteger(target.slot) && target.slot >= 0 && target.slot < board.slots && !board.occupancy.get(`${target.slot % board.cols},${Math.floor(target.slot / board.cols)}`)) {
      out.slots[item.id] = target.slot;
      return true;
    }
    if (target.exact) return false;
  }
  const spot = findSpot(board, { ...item, shape }, { prefer: target ? { x: target.x ?? 0, y: target.y ?? 0 } : null, rot: target?.rot ?? 0 });
  if (!spot) return false;
  if (board.mode === "complex") out.cells[item.id] = { x: spot.x, y: spot.y, rot: spot.rot };
  else out.slots[item.id] = spot.slot;
  return true;
}

const off = (out, id) => { delete out.cells[id]; delete out.slots[id]; delete out.equip[id]; };

/**
 * Equip into a slot position (R4-R6). Without `pos`: the active position if empty, else the first empty one, else
 * the active one (swap). A filled position swaps: the old item goes where the new one came from, else to a free
 * grid spot, else the move is refused (R6, I12).
 */
export function planEquip(ctx, itemId, { slot, pos = null } = {}) {
  const item = itemOf(ctx, itemId);
  if (!item) return { ok: false, reason: "missing" };
  const before = evaluate(ctx, ctx.placements);
  const view = before.state.slots.get(slot);
  if (!view) return { ok: false, reason: "no-slot" };
  if (!view.usable) return { ok: false, reason: "locked" };
  const q = qualify(item, view.def, { level: ctx.level });
  if (!q.ok) return q;
  const raw = rawPositions(ctx, slot, view.def.capacity);
  let at = pos;
  if (at === null) at = raw[view.active] === null || raw[view.active] === itemId ? view.active : raw.findIndex((x) => x === null || x === itemId);
  if (at < 0) at = view.active;
  if (!(Number.isInteger(at) && at >= 0 && at < view.def.capacity)) return { ok: false, reason: "bad-position" };
  const occupant = raw[at] && raw[at] !== itemId ? itemOf(ctx, raw[at]) : null;
  const from = sourceOf(ctx, itemId);
  const out = clone(ctx.placements);
  off(out, itemId);
  out.equip[itemId] = { slot, pos: at };
  let displaced = null;
  if (occupant) {
    off(out, occupant.id);
    let placed = false;
    if (from?.area === "equip") {
      const def = ctx.layout.slots.find((s) => s.id === from.slot);
      if (def && qualify(occupant, def, { level: ctx.level }).ok) { out.equip[occupant.id] = { slot: from.slot, pos: from.pos }; placed = true; }
    }
    if (!placed) placed = placeOnGrid(ctx, out, occupant, from?.area === "grid" ? { ...(from.cell ?? {}), slot: from.slot } : null);
    if (!placed) return { ok: false, reason: "no-room", blocker: occupant.name };
    displaced = occupant.id;
  }
  return finish(ctx, before, out, { slot, pos: at, displaced });
}

/** Take an item off to the grid: at `target` (a drop) or the nearest free spot; refused when nothing fits (R6, R11). */
export function planUnequip(ctx, itemId, target = null) {
  const item = itemOf(ctx, itemId);
  if (!item || !ctx.placements.equip?.[itemId]) return { ok: false, reason: "not-worn" };
  const before = evaluate(ctx, ctx.placements);
  const out = clone(ctx.placements);
  off(out, itemId);
  if (!placeOnGrid(ctx, out, item, target ? { ...target, exact: true } : null)) return { ok: false, reason: target ? "occupied" : "no-room" };
  return finish(ctx, before, out);
}

/** Switch one slot's loadout position (R5, R35; per-slot numbered buttons): one write against fresh state. */
export function planCycle(ctx, slot, pos) {
  const def = ctx.layout.slots.find((s) => s.id === slot);
  if (!def) return { ok: false, reason: "no-slot" };
  if (!(Number.isInteger(pos) && pos >= 0 && pos < def.capacity)) return { ok: false, reason: "bad-position" };
  const before = evaluate(ctx, ctx.placements);
  const out = clone(ctx.placements);
  for (const s of ctx.layout.slots) if (s.capacity > 1 && !Number.isInteger(out.active[s.id])) out.active[s.id] = before.state.slots.get(s.id)?.active ?? 0;
  delete out.set;
  out.active[slot] = pos;
  return finish(ctx, before, out, { slot, pos });
}

/** The swap key: every slot with loadouts moves to its next position. */
export function planSwitchAll(ctx) {
  const before = evaluate(ctx, ctx.placements);
  const out = clone(ctx.placements);
  let any = false;
  for (const s of ctx.layout.slots) {
    if (s.capacity < 2) continue;
    out.active[s.id] = ((before.state.slots.get(s.id)?.active ?? 0) + 1) % s.capacity;
    any = true;
  }
  if (!any) return { ok: false, reason: "no-loadouts" };
  delete out.set;
  return finish(ctx, before, out);
}

/**
 * Double-click / menu Equip (R8): an empty fitting position, never displacing. Order: backpack slots for items that
 * grant cells, then the item's listed types in order, then any other fitting slot; the slot's active position first
 * (an item put in another loadout position waits there until that position is chosen).
 */
export function planAutoEquip(ctx, itemId) {
  const item = itemOf(ctx, itemId);
  if (!item) return { ok: false, reason: "missing" };
  if (!item.equip) return { ok: false, reason: "not-equippable" };
  const { state } = evaluate(ctx, ctx.placements);
  const rank = (def) => {
    if (item.grants?.cells > 0 && def.type === "backpack") return -1;
    const i = item.equip.types.indexOf(def.type);
    return i >= 0 ? i : 100;
  };
  const candidates = ctx.layout.slots.filter((def) => state.slots.get(def.id)?.usable).sort((a, b) => rank(a) - rank(b));
  let reason = "no-free-slot";
  for (const def of candidates) {
    const q = qualify(item, def, { level: ctx.level });
    if (!q.ok) { if (q.reason === "level") reason = "level"; continue; }
    const raw = rawPositions(ctx, def.id, def.capacity);
    const act = state.slots.get(def.id).active;
    const at = raw[act] === null ? act : raw.findIndex((x) => x === null);
    if (at < 0) continue;
    return planEquip(ctx, itemId, { slot: def.id, pos: at });
  }
  return { ok: false, reason, need: item.level };
}

/**
 * Items that sit in a slot they no longer qualify for (level lost, rules changed) go back to the grid, or wait in
 * "Needs a place" if nothing fits (R38). Locked slots keep their items (R9).
 */
export function planPushOut(ctx) {
  const before = evaluate(ctx, ctx.placements);
  const out = clone(ctx.placements);
  const moved = [];
  for (const r of before.state.recovery) {
    if (r.reason === "locked") continue;
    const item = itemOf(ctx, r.id);
    off(out, r.id);
    placeOnGrid(ctx, out, item, null);
    moved.push({ id: r.id, reason: r.reason });
  }
  if (!moved.length) return { ok: true, placements: ctx.placements, sync: [], moved };
  return { ok: true, placements: out, sync: syncOf(ctx, before, evaluate(ctx, out)), moved };
}

/**
 * Native `equipped` changes (R7, I11) for items that are or were in an equipment position. Items never worn keep
 * their native flag (a world from before M5 may have dnd5e-equipped items; the startup check reports those).
 */
function syncOf(ctx, before, after) {
  const touched = new Set([...before.state.worn, ...after.state.worn]);
  return ctx.items.filter((i) => touched.has(i.id) && Boolean(i.nativeEquipped) !== after.state.equipped.has(i.id)).map((i) => ({ id: i.id, equipped: after.state.equipped.has(i.id) }));
}

/** The raw occupants of a slot's positions (from the placements, before any qualify check). */
function rawPositions(ctx, slot, capacity) {
  const list = Array(capacity).fill(null);
  for (const [id, p] of Object.entries(ctx.placements.equip ?? {})) {
    if (p?.slot === slot && Number.isInteger(p.pos) && p.pos >= 0 && p.pos < capacity && itemOf(ctx, id) && list[p.pos] === null) list[p.pos] = id;
  }
  return list;
}
