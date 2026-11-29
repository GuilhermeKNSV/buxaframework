import { isPlainObject } from "../deep.mjs";

/**
 * The small picture's framing (board 90 A; owner 2026-11-28): one framing for every small square box (DNA fields,
 * the collection, the directory, the DNA settings). The big item card keeps the whole picture. Pure.
 * rules.thumb: { zoom: 25–400 (%), x: 0–100, y: 0–100 (the picture's point at the box's centre, in %),
 *   rot: −180–180 (degrees), fit: "fill" (cover the box) | "whole" (the whole picture inside the box) }
 */
export const THUMB_DEFAULT = Object.freeze({ zoom: 100, x: 50, y: 50, rot: 0, fit: "fill" });
export const THUMB_FITS = Object.freeze(["fill", "whole"]);
const inRange = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;

/** Checks rules.thumb. err(path, message) */
export function validateThumb(thumb, err) {
  if (thumb === undefined || thumb === null) return;
  if (!isPlainObject(thumb)) return err("thumb", "zoom and position");
  if (!inRange(thumb.zoom, 25, 400)) err("thumb.zoom", "25 to 400 %");
  if (!inRange(thumb.x, 0, 100)) err("thumb.x", "0 to 100 %");
  if (!inRange(thumb.y, 0, 100)) err("thumb.y", "0 to 100 %");
  if (thumb.rot !== undefined && !inRange(thumb.rot, -180, 180)) err("thumb.rot", "−180 to 180 degrees");
  if (thumb.fit !== undefined && !THUMB_FITS.includes(thumb.fit)) err("thumb.fit", "fill or whole");
}

/** The framing, or the default (whole box filled, centred). */
export function thumbOf(rules) {
  const t = rules?.thumb;
  if (!isPlainObject(t)) return { ...THUMB_DEFAULT };
  return {
    zoom: inRange(t.zoom, 25, 400) ? t.zoom : 100,
    x: inRange(t.x, 0, 100) ? t.x : 50,
    y: inRange(t.y, 0, 100) ? t.y : 50,
    rot: inRange(t.rot, -180, 180) ? t.rot : 0,
    fit: THUMB_FITS.includes(t.fit) ? t.fit : "fill"
  };
}

/** CSS variables for a `.bxf-thumb` box ("" when nothing is set, so plain pictures stay as they were). */
export function thumbStyle(rules) {
  if (!isPlainObject(rules?.thumb)) return "";
  const t = thumbOf(rules);
  const r = (n) => Math.round(n * 100) / 100;
  return `--tz:${r(t.zoom / 100)};--tx:${r(t.x)}%;--ty:${r(t.y)}%;--tr:${r(t.rot)}deg;--tf:${t.fit === "whole" ? "contain" : "cover"}`;
}

/**
 * Moving the picture inside the box by a drag of (dx, dy) box widths (−1…1): the point under the centre moves the
 * other way, less when zoomed in. → a new framing (kept inside 0–100).
 */
export function panThumb(t, dx, dy) {
  const k = 100 / Math.max(0.25, t.zoom / 100);
  const clamp = (v) => Math.min(100, Math.max(0, Math.round(v * 10) / 10));
  return { ...t, x: clamp(t.x - dx * k), y: clamp(t.y - dy * k) };
}
