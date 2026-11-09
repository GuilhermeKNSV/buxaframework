/**
 * World equipment layout (spec equipment R1-R3, R31-R34, R47; design m5/Designer). Pure.
 * One layout for the world: tabs (own size) and slots (type, footprint, loadouts, place, look, hidden).
 * normalizeEquipmentLayout never moves or drops a slot: a slot outside its tab is kept and flagged (R3).
 */
import { isPlainObject, deepClone } from "../deep.mjs";

export const EQUIPMENT_LAYOUT_VERSION = 1;

/** Footprints in layout cells (legacy sizes). */
export const SLOT_SIZES = Object.freeze({ small: [1, 1], wide: [2, 1], tall: [1, 2], long: [1, 3], large: [2, 2] });

/** Slot types with their default size and loadout count (R2, R34). */
export const SLOT_TYPES = Object.freeze({
  weapon: { size: "long", capacity: 2 }, offhand: { size: "long", capacity: 2 }, helmet: { size: "wide", capacity: 1 },
  chestplate: { size: "large", capacity: 1 }, pants: { size: "wide", capacity: 1 }, boots: { size: "wide", capacity: 1 },
  gloves: { size: "small", capacity: 1 }, belt: { size: "wide", capacity: 1 }, mask: { size: "small", capacity: 1 },
  cape: { size: "tall", capacity: 1 }, ring: { size: "small", capacity: 1 }, necklace: { size: "small", capacity: 1 },
  misc: { size: "small", capacity: 1 }, potion: { size: "small", capacity: 1 }, scroll: { size: "tall", capacity: 1 },
  backpack: { size: "large", capacity: 1 }, gold: { size: "small", capacity: 1 }
});

export const LAYOUT_LIMITS = Object.freeze({ tabs: 16, slots: 200, capacity: [1, 12], cols: [4, 24], rows: [1, 24], slotLabel: 40, tabLabel: 32 });
export const DEFAULT_SLOT_COLOR = "#344052";

const slot = (id, type, x, y, extra = {}) => ({
  id, type, label: type.toUpperCase(), size: SLOT_TYPES[type].size, capacity: SLOT_TYPES[type].capacity,
  tab: "main", x, y, color: DEFAULT_SLOT_COLOR, bg: "", hidden: false, ...extra
});

/** A new world starts with 8 slots on one 12 × 7 tab (R34, R47). */
export function defaultEquipmentLayout() {
  return {
    schemaVersion: EQUIPMENT_LAYOUT_VERSION,
    snap: true,
    tabs: [{ id: "main", label: "Main", cols: 12, rows: 7 }],
    slots: [
      slot("weapon-1", "weapon", 1, 1), slot("offhand-1", "offhand", 10, 1), slot("helmet-1", "helmet", 5, 0),
      slot("chestplate-1", "chestplate", 5, 1), slot("gloves-1", "gloves", 3, 2), slot("belt-1", "belt", 5, 3),
      slot("pants-1", "pants", 5, 4), slot("boots-1", "boots", 7, 4)
    ]
  };
}

const isId = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(v);
const inRange = (v, [lo, hi]) => Number.isInteger(v) && v >= lo && v <= hi;
/** Free placement moves in 1/20-cell steps (R31). */
const isStep = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 24 && Math.abs(v * 20 - Math.round(v * 20)) < 1e-6;
const isColor = (v) => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);
const isPath = (v) => typeof v === "string" && v.length <= 1024 && !/[<>"]/.test(v);

/** @returns {{ value, errors: string[] }} — errors name the field; nothing is truncated or substituted. */
export function normalizeEquipmentLayout(stored) {
  const errors = [];
  const err = (f, m) => errors.push(`${f}: ${m}`);
  if (!isPlainObject(stored)) return { value: defaultEquipmentLayout(), errors: [] };
  const v = { ...defaultEquipmentLayout(), ...deepClone(stored), schemaVersion: EQUIPMENT_LAYOUT_VERSION };
  if (typeof v.snap !== "boolean") err("snap", "on or off");
  if (!Array.isArray(v.tabs) || !v.tabs.length || v.tabs.length > LAYOUT_LIMITS.tabs) err("tabs", `1 to ${LAYOUT_LIMITS.tabs} tabs`);
  const tabIds = new Set();
  const tabNames = new Set();
  (Array.isArray(v.tabs) ? v.tabs : []).forEach((t, i) => {
    const f = `tabs.${i}`;
    if (!isId(t?.id) || tabIds.has(t.id)) err(`${f}.id`, "unique id");
    tabIds.add(t?.id);
    if (typeof t?.label !== "string" || !t.label.trim() || t.label.length > LAYOUT_LIMITS.tabLabel) err(`${f}.label`, `1 to ${LAYOUT_LIMITS.tabLabel} characters`);
    else if (tabNames.has(t.label.trim().toLowerCase())) err(`${f}.label`, "another tab has this name");
    tabNames.add(t?.label?.trim?.().toLowerCase());
    if (!inRange(t?.cols, LAYOUT_LIMITS.cols)) err(`${f}.cols`, "4 to 24 columns");
    if (!inRange(t?.rows, LAYOUT_LIMITS.rows)) err(`${f}.rows`, "1 to 24 rows");
  });
  if (!Array.isArray(v.slots) || v.slots.length > LAYOUT_LIMITS.slots) err("slots", `up to ${LAYOUT_LIMITS.slots} slots`);
  const slotIds = new Set();
  (Array.isArray(v.slots) ? v.slots : []).forEach((s, i) => {
    const f = `slots.${i}`;
    if (!isId(s?.id) || slotIds.has(s.id)) err(`${f}.id`, "unique id");
    slotIds.add(s?.id);
    if (!(s?.type in SLOT_TYPES)) err(`${f}.type`, "unknown slot type");
    if (!(s?.size in SLOT_SIZES)) err(`${f}.size`, "small, wide, tall, long or large");
    if (typeof s?.label !== "string" || s.label.length > LAYOUT_LIMITS.slotLabel) err(`${f}.label`, `up to ${LAYOUT_LIMITS.slotLabel} characters`);
    if (!inRange(s?.capacity, LAYOUT_LIMITS.capacity)) err(`${f}.capacity`, "1 to 12 loadouts");
    if (!tabIds.has(s?.tab)) err(`${f}.tab`, "unknown tab");
    if (!isStep(s?.x) || !isStep(s?.y)) err(`${f}.position`, "0 to 24, in 1/20-cell steps");
    if (!isColor(s?.color)) err(`${f}.color`, "colour like #344052");
    if (!isPath(s?.bg ?? "")) err(`${f}.bg`, "an image path");
    if (typeof s?.hidden !== "boolean") err(`${f}.hidden`, "on or off");
  });
  return { value: v, errors };
}

export const slotFootprint = (s) => SLOT_SIZES[s.size] ?? [1, 1];

/** Slots that no longer fit inside their tab (after the tab shrank): flagged in the designer, never moved (R3). */
export function outOfRange(layout) {
  const tabs = new Map(layout.tabs.map((t) => [t.id, t]));
  return layout.slots.filter((s) => {
    const t = tabs.get(s.tab);
    const [w, h] = slotFootprint(s);
    return !t || s.x + w > t.cols + 1e-6 || s.y + h > t.rows + 1e-6;
  }).map((s) => s.id);
}

/** A tab never shrinks below its tallest/widest slot when the size changes (R31). */
export function minTabSize(layout, tabId) {
  let cols = LAYOUT_LIMITS.cols[0];
  let rows = LAYOUT_LIMITS.rows[0];
  for (const s of layout.slots) {
    if (s.tab !== tabId) continue;
    const [w, h] = slotFootprint(s);
    cols = Math.max(cols, Math.ceil(s.x + w - 1e-6));
    rows = Math.max(rows, Math.ceil(s.y + h - 1e-6));
  }
  return { cols, rows };
}

/** A new unique slot id for a type ("ring-3"); never reuses or renames an existing id (R3). */
export function newSlotId(layout, type) {
  const ids = new Set(layout.slots.map((s) => s.id));
  for (let n = 1; ; n++) if (!ids.has(`${type}-${n}`)) return `${type}-${n}`;
}
