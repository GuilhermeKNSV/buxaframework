/**
 * Equipment layout designer edits (spec equipment R1-R3, R31-R34, R47; design m5/Designer). Pure: each takes a
 * layout draft and returns a new one (or the same one when nothing changes). Ids are never renamed or reused (R3).
 */
import { deepClone } from "../deep.mjs";
import { SLOT_TYPES, SLOT_SIZES, DEFAULT_SLOT_COLOR, LAYOUT_LIMITS, newSlotId, minTabSize } from "./layout.mjs";

const clone = (l) => deepClone(l);
/** Snap on: whole cells; off: 1/20-cell steps (R31). Always inside 0..24. */
export const snapTo = (v, snap) => Math.max(0, Math.min(24, snap ? Math.round(v) : Math.round(v * 20) / 20));

/** New slot of a type with its default size and loadouts, at the first free spot on the tab (R34). */
export function addSlot(layout, type, tabId) {
  if (!(type in SLOT_TYPES) || layout.slots.length >= LAYOUT_LIMITS.slots) return { layout, id: null };
  const tab = layout.tabs.find((t) => t.id === tabId) ?? layout.tabs[0];
  const size = SLOT_TYPES[type].size;
  const [w, h] = SLOT_SIZES[size];
  const taken = (x, y) => layout.slots.some((s) => s.tab === tab.id && x < s.x + SLOT_SIZES[s.size][0] && x + w > s.x && y < s.y + SLOT_SIZES[s.size][1] && y + h > s.y);
  let at = { x: 0, y: 0 };
  search: for (let y = 0; y + h <= tab.rows; y++) for (let x = 0; x + w <= tab.cols; x++) if (!taken(x, y)) { at = { x, y }; break search; }
  const id = newSlotId(layout, type);
  const next = clone(layout);
  next.slots.push({ id, type, label: type.toUpperCase(), size, capacity: SLOT_TYPES[type].capacity, tab: tab.id, x: at.x, y: at.y, color: DEFAULT_SLOT_COLOR, bg: "", hidden: false });
  return { layout: next, id };
}

/** Move a slot (drag); kept inside its tab. */
export function moveSlot(layout, id, x, y) {
  const s = layout.slots.find((v) => v.id === id);
  if (!s) return layout;
  const tab = layout.tabs.find((t) => t.id === s.tab);
  const [w, h] = SLOT_SIZES[s.size] ?? [1, 1];
  const nx = Math.max(0, Math.min(tab ? tab.cols - w : 24, snapTo(x, layout.snap)));
  const ny = Math.max(0, Math.min(tab ? tab.rows - h : 24, snapTo(y, layout.snap)));
  if (nx === s.x && ny === s.y) return layout;
  const next = clone(layout);
  Object.assign(next.slots.find((v) => v.id === id), { x: nx, y: ny });
  return next;
}

/** Change slot fields (label, type, size, capacity, color, bg, hidden). Unknown fields are ignored. */
export function editSlot(layout, id, patch) {
  const allowed = ["label", "type", "size", "capacity", "color", "bg", "hidden"];
  const next = clone(layout);
  const s = next.slots.find((v) => v.id === id);
  if (!s) return layout;
  for (const k of allowed) if (k in patch) s[k] = patch[k];
  return next;
}

/** A copy gets a new id and is placed where the GM clicks (R33). */
export function copySlot(layout, id, x, y) {
  const s = layout.slots.find((v) => v.id === id);
  if (!s || layout.slots.length >= LAYOUT_LIMITS.slots) return { layout, id: null };
  const copyId = newSlotId(layout, s.type);
  const next = clone(layout);
  next.slots.push({ ...deepClone(s), id: copyId, x: snapTo(x, layout.snap), y: snapTo(y, layout.snap) });
  return { layout: next, id: copyId };
}

export function deleteSlot(layout, id) {
  if (!layout.slots.some((s) => s.id === id)) return layout;
  const next = clone(layout);
  next.slots = next.slots.filter((s) => s.id !== id);
  return next;
}

/** Tabs: up to 16; a new tab gets a unique name ("Tab 2"). */
export function addTab(layout, label = "Tab") {
  if (layout.tabs.length >= LAYOUT_LIMITS.tabs) return { layout, id: null };
  const ids = new Set(layout.tabs.map((t) => t.id));
  const names = new Set(layout.tabs.map((t) => t.label.toLowerCase()));
  let n = layout.tabs.length + 1;
  while (ids.has(`tab-${n}`) || names.has(`${label} ${n}`.toLowerCase())) n++;
  const next = clone(layout);
  next.tabs.push({ id: `tab-${n}`, label: `${label} ${n}`, cols: 12, rows: 9, bg: "", dim: 40 });
  return { layout: next, id: `tab-${n}` };
}

/** Change a tab's label, size, background or darkening. Size never goes below its slots (R31). */
export function editTab(layout, id, patch) {
  const next = clone(layout);
  const t = next.tabs.find((v) => v.id === id);
  if (!t) return layout;
  if ("label" in patch) t.label = patch.label;
  if ("bg" in patch) t.bg = patch.bg;
  if ("dim" in patch) t.dim = patch.dim;
  const min = minTabSize(layout, id);
  if ("cols" in patch && Number.isInteger(patch.cols)) t.cols = Math.max(min.cols, Math.min(LAYOUT_LIMITS.cols[1], patch.cols));
  if ("rows" in patch && Number.isInteger(patch.rows)) t.rows = Math.max(min.rows, Math.min(LAYOUT_LIMITS.rows[1], patch.rows));
  return next;
}

/** Deleting a tab deletes its slots (the window asks first when it has any, R32); the last tab stays. */
export function deleteTab(layout, id) {
  if (layout.tabs.length <= 1 || !layout.tabs.some((t) => t.id === id)) return layout;
  const next = clone(layout);
  next.tabs = next.tabs.filter((t) => t.id !== id);
  next.slots = next.slots.filter((s) => s.tab !== id);
  return next;
}
