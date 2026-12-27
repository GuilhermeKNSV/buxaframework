/**
 * World equipment layout (spec equipment R1-R3, R31-R34, R47; design m5/Designer). Pure.
 * One layout for the world: tabs (own size) and slots (type, footprint, loadouts, place, look, hidden).
 * normalizeEquipmentLayout never moves or drops a slot: a slot outside its tab is kept and flagged (R3).
 */
import { isPlainObject, deepClone } from "../deep.mjs";

export const EQUIPMENT_LAYOUT_VERSION = 1;

/** Footprints in layout cells (legacy sizes). */
export const SLOT_SIZES = Object.freeze({ small: [1, 1], wide: [2, 1], tall: [1, 2], long: [1, 3], large: [2, 2], body: [2, 3], huge: [2, 4], broad: [3, 2] });

/** Slot types with their default size and loadout count (R2, R34). */
export const SLOT_TYPES = Object.freeze({
  weapon: { size: "huge", capacity: 2 }, offhand: { size: "huge", capacity: 2 }, helmet: { size: "wide", capacity: 1 },
  chestplate: { size: "body", capacity: 1 }, pants: { size: "wide", capacity: 1 }, boots: { size: "wide", capacity: 1 },
  gloves: { size: "small", capacity: 1 }, belt: { size: "wide", capacity: 1 }, mask: { size: "small", capacity: 1 },
  cape: { size: "tall", capacity: 1 }, ring: { size: "small", capacity: 1 }, necklace: { size: "small", capacity: 1 },
  misc: { size: "small", capacity: 1 }, potion: { size: "small", capacity: 1 }, scroll: { size: "tall", capacity: 1 },
  backpack: { size: "large", capacity: 1 }, gold: { size: "small", capacity: 1 },
  // Board 81 (owner 2026-11-25): the party's things. A carriage goes in a Vehicle slot and unlocks Cargo slots.
  vehicle: { size: "body", capacity: 1 }, mount: { size: "large", capacity: 1 }, base: { size: "broad", capacity: 1 }, cargo: { size: "large", capacity: 1 }
});

export const LAYOUT_LIMITS = Object.freeze({ tabs: 16, slots: 200, capacity: [1, 12], cols: [4, 24], rows: [1, 24], slotLabel: 40, tabLabel: 32 });
export const DEFAULT_SLOT_COLOR = "#344052";

const slot = (id, type, x, y, extra = {}) => ({
  id, type, label: type.toUpperCase(), size: SLOT_TYPES[type].size, capacity: SLOT_TYPES[type].capacity,
  tab: "main", x, y, color: DEFAULT_SLOT_COLOR, bg: "", hidden: false, ...extra
});

/**
 * A new world starts with an ARPG paper-doll on one tab (owner reference 2026-11-09, design m5/Sheet):
 * 10 × 11; two columns with the character between them (board 136 A, 2026-12-26), five flasks and small things below.
 */
export function defaultEquipmentLayout() {
  return {
    schemaVersion: EQUIPMENT_LAYOUT_VERSION,
    snap: true,
    // How item pictures sit in slots, world default (owner pick 2026-11-09: diagonal; items can choose their own).
    art: "diagonal",
    // Fade the picture edges into the slot: off by default (owner 2026-11-09: it cuts into the picture).
    fade: false,
    tabs: [{ id: "main", label: "Main", cols: 10, rows: 11, bg: "", dim: 40 }],
    slots: [
      slot("weapon-1", "weapon", 0.15, 3.45), slot("offhand-1", "offhand", 7.85, 3.45), slot("helmet-1", "helmet", 0.15, 0.15, { size: "large" }),
      slot("necklace-1", "necklace", 2.3, 9.75), slot("chestplate-1", "chestplate", 7.85, 0.15), slot("ring-1", "ring", 0.15, 2.3),
      slot("ring-2", "ring", 1.15, 2.3), slot("gloves-1", "gloves", 0.15, 7.6, { size: "large" }), slot("boots-1", "boots", 7.85, 7.6, { size: "large" }),
      slot("belt-1", "belt", 3.45, 9.75),
      ...[0, 1, 2, 3, 4].map((i) => slot(`potion-${i + 1}`, "potion", Math.round((2.4 + i * 1.05) * 20) / 20, 7.6, { size: "tall" })),
      slot("misc-1", "misc", 5.6, 9.75), slot("misc-2", "misc", 6.75, 9.75)
    ]
  };
}

/**
 * Board 81: the party is not a person, so its own layout starts with no slots at all; the GM adds a Vehicle slot,
 * hidden Cargo slots and so on in the designer (Party).
 */
export function emptyEquipmentLayout() {
  return { ...defaultEquipmentLayout(), tabs: [{ id: "main", label: "Main", cols: 10, rows: 5, bg: "", dim: 40 }], slots: [] };
}

const isId = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(v);
const inRange = (v, [lo, hi]) => Number.isInteger(v) && v >= lo && v <= hi;
/** Free placement moves in 1/20-cell steps (R31). */
const isStep = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 24 && Math.abs(v * 20 - Math.round(v * 20)) < 1e-6;
const isColor = (v) => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);
const isPath = (v) => typeof v === "string" && v.length <= 1024 && !/[<>"'()\\]/.test(v);

/** @returns {{ value, errors: string[] }} — errors name the field; nothing is truncated or substituted. */
export function normalizeEquipmentLayout(stored) {
  const errors = [];
  const err = (f, m) => errors.push(`${f}: ${m}`);
  if (!isPlainObject(stored)) return { value: defaultEquipmentLayout(), errors: [] };
  const v = { ...defaultEquipmentLayout(), ...deepClone(stored), schemaVersion: EQUIPMENT_LAYOUT_VERSION };
  if (typeof v.snap !== "boolean") err("snap", "on or off");
  if (!["fit", "fill", "diagonal"].includes(v.art)) err("art", "fit, fill or diagonal");
  if (v.fade !== undefined && typeof v.fade !== "boolean") err("fade", "on or off");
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
    // Panel background (owner pick Q4): an image and how much it is darkened, 0-90 %.
    if (t?.bg !== undefined && !isPath(t.bg)) err(`${f}.bg`, "an image path");
    if (t?.dim !== undefined && !(Number.isInteger(t.dim) && t.dim >= 0 && t.dim <= 90)) err(`${f}.dim`, "0 to 90 %");
  });
  if (!Array.isArray(v.slots) || v.slots.length > LAYOUT_LIMITS.slots) err("slots", `up to ${LAYOUT_LIMITS.slots} slots`);
  const slotIds = new Set();
  (Array.isArray(v.slots) ? v.slots : []).forEach((s, i) => {
    const f = `slots.${i}`;
    if (!isId(s?.id) || slotIds.has(s.id)) err(`${f}.id`, "unique id");
    slotIds.add(s?.id);
    if (!(s?.type in SLOT_TYPES)) err(`${f}.type`, "unknown slot type");
    if (!(s?.size in SLOT_SIZES)) err(`${f}.size`, "small, wide, tall, long, large, body or huge");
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

/**
 * Loadouts (spec R5, R35; owner 2026-11-09 picked per-slot buttons, Q2 B): each slot with loadouts has its own active
 * position (`active[slotId]`). `set` is read only as a fallback for placements written before that change.
 */
export const activePos = (def, active = {}, set = 0) => {
  const a = active?.[def.id];
  if (Number.isInteger(a) && a >= 0 && a < def.capacity) return a;
  return Math.min(Number.isInteger(set) && set >= 0 ? set : 0, def.capacity - 1);
};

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
