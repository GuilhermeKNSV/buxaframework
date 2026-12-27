/**
 * The character's picture on its sheet (board 136 A): the tall one in the side column ("side") and the one the
 * equipment slots stand around ("gear"). Pure.
 * Actor flag `sheetArt` = { schemaVersion, src: { side, gear }, fits: [{ img, view, x, y, zoom, rot, flip, ar }] }
 *   src.side "" = the character's full body; src.gear "" = the equipment panel's own art when the GM gave it one, else
 *   the same picture as the side.
 *   A fit belongs to a picture, so changing looks keeps how each one was placed. No fit: covers the box from the top.
 *   x, y = % of the box moved from there; zoom 0.2–8; rot -180–180°; ar = the picture's width / height.
 */
import { isPlainObject } from "../deep.mjs";

export const SHEET_ART_VERSION = 1;
export const ART_VIEWS = Object.freeze(["side", "gear"]);
export const ART_FIT = Object.freeze({ x: 0, y: 0, zoom: 1, rot: 0, flip: false });
export const ART_ZOOM = Object.freeze([0.2, 8]);
const FITS_KEPT = 40;

const num = (v, lo, hi, or) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
const round = (v) => Math.round(v * 100) / 100;

/** A placement with every number in its range; anything unreadable is the default. */
export function cleanFit(f) {
  const g = isPlainObject(f) ? f : {};
  return { x: round(num(g.x, -400, 400, 0)), y: round(num(g.y, -400, 400, 0)), zoom: round(num(g.zoom, ...ART_ZOOM, 1)), rot: Math.round(num(g.rot, -180, 180, 0)), flip: g.flip === true };
}

const isDefault = (f) => f.x === 0 && f.y === 0 && f.zoom === 1 && f.rot === 0 && !f.flip;
const text = (v) => (typeof v === "string" ? v : "");
const readFlag = (flag) => {
  const g = isPlainObject(flag) ? flag : {};
  return { src: { side: text(g.src?.side), gear: text(g.src?.gear) }, fits: (Array.isArray(g.fits) ? g.fits : []).filter((f) => isPlainObject(f) && text(f.img) && ART_VIEWS.includes(f.view)) };
};

/** The picture and placement of one view. base = { full: the full body, panel: the equipment panel's art }. own: placed by hand for this view. */
export function sheetArtOf(flag, { full = "", panel = "" } = {}, view = "side") {
  const { src, fits } = readFlag(flag);
  const side = src.side || full || "";
  const img = view === "gear" ? src.gear || panel || side : side;
  const at = (v) => fits.find((f) => f.img === img && f.view === v);
  const found = at(view) ?? at("side");
  return { img, picked: Boolean(src[view]), own: Boolean(at(view)), fit: cleanFit(found), ar: num(found?.ar, 0.05, 20, null) };
}

/** CSS variables for the picture element (styles/features/char-sheet.css draws from them). */
export function sheetArtStyle({ fit, ar }) {
  return `--x:${fit.x};--y:${fit.y};--z:${fit.zoom};--t:${fit.rot}deg;--f:${fit.flip ? -1 : 1}${ar ? `;--ar:${round(ar)}` : ""}`;
}

/** The flag with this view's picture placed anew (fit null: back to the default placement). */
export function withFit(flag, base, view, fit, ar = null) {
  const { img } = sheetArtOf(flag, base, view);
  const { src, fits } = readFlag(flag);
  const rest = fits.filter((f) => !(f.img === img && f.view === view));
  const next = fit ? cleanFit(fit) : null;
  // The gear view falls back to the side's placement, so its own default placement is worth keeping.
  const keep = next && (view === "gear" || !isDefault(next));
  return { schemaVersion: SHEET_ART_VERSION, src, fits: [...rest, ...(keep ? [{ img, view, ...next, ...(num(ar, 0.05, 20, null) ? { ar: round(ar) } : {}) }] : [])].slice(-FITS_KEPT) };
}

/** The flag with another picture for this view ("" = back to the full body / the side's picture). */
export function withPicture(flag, view, path) {
  const { src, fits } = readFlag(flag);
  return { schemaVersion: SHEET_ART_VERSION, src: { ...src, [view]: text(path).trim() }, fits };
}

/** Zoom that keeps the picture's point under the pointer in place. at = pointer as % of the box, from its middle. */
export function zoomAt(fit, factor, at = { x: 0, y: 0 }, base = { x: 0, y: 0 }) {
  const zoom = Math.min(ART_ZOOM[1], Math.max(ART_ZOOM[0], fit.zoom * factor));
  const k = zoom / fit.zoom;
  const move = (v, p, b) => p - (p - (b + v)) * k - b;
  return cleanFit({ ...fit, zoom, x: move(fit.x, at.x, base.x), y: move(fit.y, at.y, base.y) });
}
