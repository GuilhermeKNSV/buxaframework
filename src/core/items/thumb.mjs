import { isPlainObject } from "../deep.mjs";

/**
 * The small picture's framing (board 90 A; owner 2026-11-28): one framing for every small square box (DNA fields,
 * the collection, the directory, the DNA settings). The big item card keeps the whole picture. Pure.
 * rules.thumb: { zoom: 100–400 (%), x: 0–100, y: 0–100 (the picture's point at the box's centre, in %) }
 */
export const THUMB_DEFAULT = Object.freeze({ zoom: 100, x: 50, y: 50 });
const inRange = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;

/** Checks rules.thumb. err(path, message) */
export function validateThumb(thumb, err) {
  if (thumb === undefined || thumb === null) return;
  if (!isPlainObject(thumb)) return err("thumb", "zoom and position");
  if (!inRange(thumb.zoom, 100, 400)) err("thumb.zoom", "100 to 400 %");
  if (!inRange(thumb.x, 0, 100)) err("thumb.x", "0 to 100 %");
  if (!inRange(thumb.y, 0, 100)) err("thumb.y", "0 to 100 %");
}

/** The framing, or the default (whole picture, centred). */
export function thumbOf(rules) {
  const t = rules?.thumb;
  if (!isPlainObject(t)) return { ...THUMB_DEFAULT };
  return {
    zoom: inRange(t.zoom, 100, 400) ? t.zoom : 100,
    x: inRange(t.x, 0, 100) ? t.x : 50,
    y: inRange(t.y, 0, 100) ? t.y : 50
  };
}

/** CSS variables for a `.bxf-thumb` box ("" when nothing is set, so plain pictures stay as they were). */
export function thumbStyle(rules) {
  if (!isPlainObject(rules?.thumb)) return "";
  const t = thumbOf(rules);
  const r = (n) => Math.round(n * 100) / 100;
  return `--tz:${r(t.zoom / 100)};--tx:${r(t.x)}%;--ty:${r(t.y)}%`;
}

/**
 * Moving the picture inside the box by a drag of (dx, dy) box widths (−1…1): the point under the centre moves the
 * other way, less when zoomed in. → a new framing (kept inside 0–100).
 */
export function panThumb(t, dx, dy) {
  const k = 100 / Math.max(1, t.zoom / 100) / 1;
  const clamp = (v) => Math.min(100, Math.max(0, Math.round(v * 10) / 10));
  return { ...t, x: clamp(t.x - dx * k), y: clamp(t.y - dy * k) };
}
