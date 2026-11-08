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

export const emptyPlacements = () => ({ schemaVersion: INVENTORY_VERSION, rev: 0, cells: {}, slots: {} });

/** The actor's `inventory` flag, or empty for missing / unknown data (ADR 0001). */
export function readPlacements(stored) {
  const r = readVersioned(stored, [INVENTORY_VERSION]);
  if (!r.ok) return emptyPlacements();
  return { ...emptyPlacements(), ...deepClone(r.value), cells: { ...(r.value.cells ?? {}) }, slots: { ...(r.value.slots ?? {}) } };
}

/**
 * @param {object} cfg normalised inventory config
 * @param {Array<{ id, name, shape?, quantity, weight?, rarity?, stackKey?, maxStack? }>} items  inventory items (conditions excluded by the caller, R34)
 * @param {object} placements readPlacements()
 */
export function readBoard(cfg, items, placements) {
  const complex = cfg.mode === "complex";
  const cols = complex ? cfg.columns : Math.min(10, cfg.slots);
  const rows = complex ? cfg.rows : Math.ceil(cfg.slots / cols);
  const occupancy = new Map();
  const placed = [];
  const overflow = [];
  const sorted = [...items].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  for (const item of sorted) {
    const shape = complex ? normalizeShape(item.shape) : [[0, 0]];
    let pos = null;
    if (complex) {
      const p = placements.cells[item.id];
      if (p && Number.isInteger(p.x) && Number.isInteger(p.y) && ROTATIONS.includes(p.rot ?? 0)) pos = { x: p.x, y: p.y, rot: p.rot ?? 0 };
    } else {
      const s = placements.slots[item.id];
      if (Number.isInteger(s) && s >= 0 && s < cfg.slots) pos = { x: s % cols, y: Math.floor(s / cols), rot: 0, slot: s };
    }
    if (!pos) { overflow.push({ ...item, reason: "new" }); continue; }
    const cells = footprint(shape, pos);
    const outside = cells.some(([x, y]) => x < 0 || y < 0 || x >= cols || y >= rows);
    const clash = cells.some(([x, y]) => occupancy.has(cellKey(x, y)));
    if (outside || clash) { overflow.push({ ...item, reason: outside ? "outside" : "overlap" }); continue; }
    for (const [x, y] of cells) occupancy.set(cellKey(x, y), item.id);
    placed.push({ ...item, shape, ...pos, cells });
  }
  const used = complex ? occupancy.size : placed.length;
  const capacity = complex ? cols * rows : cfg.slots;
  const weight = items.reduce((s, i) => s + (Number(i.weight) || 0) * (Number(i.quantity) || 0), 0);
  return {
    mode: cfg.mode, cols, rows, slots: cfg.slots, occupancy, placed, overflow, used, capacity,
    weight: { enabled: cfg.weight.enabled, total: Math.round(weight * 100) / 100, capacity: cfg.weight.capacity, over: cfg.weight.enabled && weight > cfg.weight.capacity }
  };
}

/** Free in Simple mode: slot index not taken (slots past the last full row are outside). */
export const slotFree = (board, slot, ignoreId = null) => {
  if (!(Number.isInteger(slot) && slot >= 0 && slot < board.slots)) return false;
  const who = board.occupancy.get(cellKey(slot % board.cols, Math.floor(slot / board.cols)));
  return !who || who === ignoreId;
};
