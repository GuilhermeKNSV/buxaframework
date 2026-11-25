/**
 * Inventory board model (spec inventory R1-R2, R19-R21, R32-R34, ADR 0008). Pure: reading never places,
 * moves or repairs anything. Items with no valid placement go to the overflow tray with a reason.
 */
import { isPlainObject, deepClone } from "../deep.mjs";
import { readVersioned } from "../versioned.mjs";
import { ROTATIONS, normalizeShape, footprint, cellKey } from "./geometry.mjs";

export const INVENTORY_VERSION = 1;
export const INVENTORY_CONFIG_VERSION = 1;
export const MODES = Object.freeze(["simple", "complex"]);

export const defaultInventoryConfig = () => ({
  schemaVersion: INVENTORY_CONFIG_VERSION,
  mode: "simple", slots: 50, columns: 10, rows: 5,
  weight: { enabled: false, capacity: 100 },
  playersAutoPack: false
});

const inRange = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

export function normalizeInventoryConfig(stored) {
  const d = defaultInventoryConfig();
  const v = isPlainObject(stored) ? { ...d, ...deepClone(stored), weight: { ...d.weight, ...(stored.weight ?? {}) } } : d;
  const errors = [];
  if (!MODES.includes(v.mode)) errors.push("mode: simple or complex");
  if (!inRange(v.slots, 1, 200)) errors.push("slots: 1 to 200");
  if (!inRange(v.columns, 2, 20)) errors.push("columns: 2 to 20");
  if (!inRange(v.rows, 1, 40)) errors.push("rows: 1 to 40");
  if (!(Number.isFinite(v.weight.capacity) && v.weight.capacity >= 0 && v.weight.capacity <= 1e6)) errors.push("weight.capacity: 0 to 1,000,000");
  v.schemaVersion = INVENTORY_CONFIG_VERSION;
  return { value: v, errors };
}

/**
 * Placements on an actor (one flag, one revision, so a move between the grid and equipment is one write):
 * cells (Complex) / slots (Simple) for the grid, equip { itemId: { slot, pos } } and active { slotId: pos } for
 * equipment (spec equipment R5, R7; M5), active { slotId: pos } = each loadout slot's position (set: old fallback).
 */
export const emptyPlacements = () => ({ schemaVersion: INVENTORY_VERSION, rev: 0, cells: {}, slots: {}, equip: {}, active: {}, bags: {} });

/** The actor's `inventory` flag, or empty for missing / unknown data (ADR 0001). */
export function readPlacements(stored) {
  const r = readVersioned(stored, [INVENTORY_VERSION]);
  if (!r.ok) return emptyPlacements();
  const obj = (v) => (isPlainObject(v) ? { ...v } : {});
  return { ...emptyPlacements(), ...deepClone(r.value), cells: obj(r.value.cells), slots: obj(r.value.slots), equip: obj(r.value.equip), active: obj(r.value.active), bags: obj(r.value.bags) };
}

/**
 * @param {object} cfg normalised inventory config
 * @param {Array<{ id, name, shape?, quantity, weight?, rarity?, stackKey?, maxStack? }>} items  inventory items (conditions excluded by the caller, R34)
 * @param {object} placements readPlacements()
 * @param {{ bonus?: number, worn?: Set<string> }} [extra]  bonus cells from equipped items (equipment R10, D5) and
 *   the ids of items in equipment positions (they are not on the grid).
 */
export function readBoard(cfg, items, placements, { bonus = 0, worn = null } = {}) {
  const complex = cfg.mode === "complex";
  // Bonus cells: Simple adds slots; Complex adds rows, the unused end of the last row is blocked (D5).
  const slotsTotal = cfg.slots + (complex ? 0 : bonus);
  // Board 81: a party may start with no cells at all (simple mode: one column, no rows; nothing divides by zero).
  const cols = complex ? cfg.columns : Math.max(1, Math.min(10, slotsTotal));
  const extraRows = complex ? Math.ceil(bonus / cols) : 0;
  const rows = complex ? cfg.rows + extraRows : Math.ceil(slotsTotal / cols);
  const blockedCount = complex ? extraRows * cols - bonus : 0;
  const blocked = new Set(Array.from({ length: blockedCount }, (_, i) => `${cols - 1 - i},${rows - 1}`));
  const occupancy = new Map();
  const placed = [];
  const overflow = [];
  const sorted = [...items].filter((i) => !worn?.has(i.id)).sort((a, b) => String(a.id).localeCompare(String(b.id)));
  for (const item of sorted) {
    const shape = complex ? normalizeShape(item.shape) : [[0, 0]];
    let pos = null;
    if (complex) {
      const p = placements.cells[item.id];
      if (p && Number.isInteger(p.x) && Number.isInteger(p.y) && ROTATIONS.includes(p.rot ?? 0)) pos = { x: p.x, y: p.y, rot: p.rot ?? 0 };
    } else {
      const s = placements.slots[item.id];
      if (Number.isInteger(s) && s >= 0 && s < slotsTotal) pos = { x: s % cols, y: Math.floor(s / cols), rot: 0, slot: s };
    }
    if (!pos) { overflow.push({ ...item, reason: "new" }); continue; }
    const cells = footprint(shape, pos);
    const outside = cells.some(([x, y]) => x < 0 || y < 0 || x >= cols || y >= rows || blocked.has(cellKey(x, y)));
    const clash = cells.some(([x, y]) => occupancy.has(cellKey(x, y)));
    if (outside || clash) { overflow.push({ ...item, reason: outside ? "outside" : "overlap" }); continue; }
    for (const [x, y] of cells) occupancy.set(cellKey(x, y), item.id);
    placed.push({ ...item, shape, ...pos, cells });
  }
  // NPCs (cfg.autoFill, owner 2026-11-14): an item with no square yet takes the first free one, so nothing waits aside
  // (e.g. items placed when the world used the complex grid). Only the view; nothing is written.
  if (!complex && cfg.autoFill) {
    let next = 0;
    for (const item of overflow.filter((o) => o.reason === "new")) {
      while (next < slotsTotal && occupancy.has(cellKey(next % cols, Math.floor(next / cols)))) next += 1;
      if (next >= slotsTotal) break;
      const pos = { x: next % cols, y: Math.floor(next / cols), rot: 0, slot: next };
      occupancy.set(cellKey(pos.x, pos.y), item.id);
      const { reason: _r, ...it } = item;
      placed.push({ ...it, shape: [[0, 0]], ...pos, cells: [[pos.x, pos.y]] });
      overflow.splice(overflow.indexOf(item), 1);
    }
  }
  const used = complex ? occupancy.size : placed.length;
  const capacity = complex ? cols * rows - blockedCount : slotsTotal;
  const weight = items.reduce((s, i) => s + (Number(i.weight) || 0) * (Number(i.quantity) || 0), 0);
  return {
    mode: cfg.mode, cols, rows, slots: slotsTotal, bonus, blocked, occupancy, placed, overflow, used, capacity,
    weight: { enabled: cfg.weight.enabled, total: Math.round(weight * 100) / 100, capacity: cfg.weight.capacity, over: cfg.weight.enabled && weight > cfg.weight.capacity }
  };
}

/** Free in Simple mode: slot index not taken (slots past the last full row are outside). */
export const slotFree = (board, slot, ignoreId = null) => {
  if (!(Number.isInteger(slot) && slot >= 0 && slot < board.slots)) return false;
  const who = board.occupancy.get(cellKey(slot % board.cols, Math.floor(slot / board.cols)));
  return !who || who === ignoreId;
};
