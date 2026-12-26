import { isPlainObject } from "../deep.mjs";

/**
 * Map journals (board 97, owner 2026-11-29). Pure.
 * flag journal.map = { src, pins: [pin], notes: [note], fog: { on, cols, rows, open }, party: { x, y } | null }
 *   pin  = { id, x, y, label, journal: JournalEntry uuid | "", hidden }   (x, y: 0..1 of the picture)
 *   note = { id, x, y, text, hidden }
 *   fog: a grid over the picture; `open` is one character per cell, "1" revealed, "0" hidden (row by row).
 * Players never see hidden pins or notes, and see hidden fog cells as solid black.
 */
export const MAP_LIMITS = Object.freeze({ pins: 200, notes: 200, label: 60, text: 200, cols: 64 });
const ID = /^[A-Za-z0-9]{1,24}$/;
const unit = (v) => Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.5;
const str = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");

/** The fog grid for a picture of this shape: up to 64 columns, square cells. */
export function fogSize(width, height) {
  const cols = MAP_LIMITS.cols;
  const rows = Math.max(1, Math.min(64, Math.round(cols * (height > 0 && width > 0 ? height / width : 0.625))));
  return { cols, rows };
}

export function readMap(raw) {
  const m = isPlainObject(raw) ? raw : {};
  const pins = (Array.isArray(m.pins) ? m.pins : []).filter((p) => isPlainObject(p) && ID.test(p.id ?? "")).slice(0, MAP_LIMITS.pins)
    .map((p) => ({ id: p.id, x: unit(p.x), y: unit(p.y), label: str(p.label, MAP_LIMITS.label), journal: str(p.journal, 300), hidden: p.hidden === true }));
  const notes = (Array.isArray(m.notes) ? m.notes : []).filter((p) => isPlainObject(p) && ID.test(p.id ?? "")).slice(0, MAP_LIMITS.notes)
    .map((p) => ({ id: p.id, x: unit(p.x), y: unit(p.y), text: str(p.text, MAP_LIMITS.text), hidden: p.hidden === true }));
  const f = isPlainObject(m.fog) ? m.fog : {};
  const cols = Number.isInteger(f.cols) && f.cols >= 1 && f.cols <= 64 ? f.cols : 0;
  const rows = Number.isInteger(f.rows) && f.rows >= 1 && f.rows <= 64 ? f.rows : 0;
  const open = typeof f.open === "string" && f.open.length === cols * rows && /^[01]*$/.test(f.open) ? f.open : "1".repeat(cols * rows);
  const party = isPlainObject(m.party) ? { x: unit(m.party.x), y: unit(m.party.y) } : null;
  return { src: str(m.src, 500), pins, notes, fog: { on: f.on === true && cols > 0, cols, rows, open }, party };
}

/** Turn fog on (everything hidden) or off. */
export function fogToggle(map, on, size) {
  if (!on) return { ...map, fog: { ...map.fog, on: false } };
  const { cols, rows } = map.fog.cols ? map.fog : size;
  return { ...map, fog: { on: true, cols, rows, open: map.fog.cols ? map.fog.open : "0".repeat(cols * rows) } };
}

/** Paint the fog: cells within `r` cells of (x, y) (0..1) become revealed (open) or hidden. */
export function fogPaint(fog, x, y, r, open) {
  if (!fog.on) return fog;
  const cx = x * fog.cols;
  const cy = y * fog.rows;
  const cells = fog.open.split("");
  for (let j = Math.max(0, Math.floor(cy - r)); j <= Math.min(fog.rows - 1, Math.ceil(cy + r)); j++) {
    for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(fog.cols - 1, Math.ceil(cx + r)); i++) {
      if (Math.hypot(i + 0.5 - cx, j + 0.5 - cy) <= r) cells[j * fog.cols + i] = open ? "1" : "0";
    }
  }
  return { ...fog, open: cells.join("") };
}

/** One stroke: a fast drag only reports a few points, so the line between two of them is painted too. */
export function fogStroke(fog, from, to, r, open) {
  const n = Math.max(1, Math.ceil(Math.hypot((to.x - from.x) * fog.cols, (to.y - from.y) * fog.rows) / Math.max(0.5, r / 2)));
  let next = fog;
  for (let i = 1; i <= n; i++) next = fogPaint(next, from.x + ((to.x - from.x) * i) / n, from.y + ((to.y - from.y) * i) / n, r, open);
  return next;
}

/** Whether a point (0..1) is under hidden fog. */
export function fogged(fog, x, y) {
  if (!fog.on) return false;
  const i = Math.min(fog.cols - 1, Math.floor(x * fog.cols));
  const j = Math.min(fog.rows - 1, Math.floor(y * fog.rows));
  return fog.open[j * fog.cols + i] !== "1";
}

/** Pins, notes and the party marker edits. op: { kind, list?: "pins" | "notes", id?, ...fields } → next map */
export function mapEdit(map, op) {
  const list = op.list === "notes" ? "notes" : "pins";
  switch (op.kind) {
    case "add": {
      const max = MAP_LIMITS[list];
      if (map[list].length >= max) return map;
      const item = list === "pins" ? { id: op.id, x: unit(op.x), y: unit(op.y), label: str(op.label, MAP_LIMITS.label), journal: "", hidden: true } : { id: op.id, x: unit(op.x), y: unit(op.y), text: str(op.text, MAP_LIMITS.text), hidden: false };
      return { ...map, [list]: [...map[list], item] };
    }
    case "set": return { ...map, [list]: map[list].map((p) => (p.id !== op.id ? p : { ...p, ...pick(op, list) })) };
    case "move": return { ...map, [list]: map[list].map((p) => (p.id !== op.id ? p : { ...p, x: unit(op.x), y: unit(op.y) })) };
    case "remove": return { ...map, [list]: map[list].filter((p) => p.id !== op.id) };
    case "party": return { ...map, party: op.x === null ? null : { x: unit(op.x), y: unit(op.y) } };
    default: return map;
  }
}
function pick(op, list) {
  const out = {};
  if (typeof op.hidden === "boolean") out.hidden = op.hidden;
  if (list === "pins") { if (typeof op.label === "string") out.label = op.label.slice(0, MAP_LIMITS.label); if (typeof op.journal === "string") out.journal = op.journal.slice(0, 300); }
  else if (typeof op.text === "string") out.text = op.text.slice(0, MAP_LIMITS.text);
  return out;
}

/** What a viewer sees: players lose hidden pins / notes and pins under fog. */
export function mapView(map, isGM) {
  if (isGM) return map;
  const seen = (p) => !p.hidden && !fogged(map.fog, p.x, p.y);
  return { ...map, pins: map.pins.filter(seen), notes: map.notes.filter(seen) };
}
