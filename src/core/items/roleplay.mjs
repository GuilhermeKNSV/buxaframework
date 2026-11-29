/**
 * Roleplay pieces of an item (board 73 A, owner 2026-11-23). Pure.
 * rules.roleplay.image = { src, zoom, fit, size, card, title, titleText, table }
 *   src:   the picture that replaces the item sheet (a letter, a written page, a map).
 *   zoom:  the mouse wheel zooms and dragging moves (for maps); off: the picture as it is.
 *   fit:   "contain" shows the whole picture; "cover" fills the window.
 *   size:  the window: "auto" (the picture's own size, kept on screen), "small" or "large".
 *   card:  players may flip to the item card (the GM always can).
 *   title: the window title: the item's name, none, or a custom text (titleText).
 *   table: "Show to the table": whoever has the item can put the picture on everyone's screen.
 * No image object: the item shows its normal card.
 */
import { isPlainObject } from "../deep.mjs";

export const RP_FIT = Object.freeze(["contain", "cover"]);
export const RP_SIZE = Object.freeze(["auto", "small", "large"]);
export const RP_TITLE = Object.freeze(["name", "none", "custom"]);
export const RP_SRC_MAX = 500;
export const RP_TITLE_MAX = 80;
export const RP_WIDTH = Object.freeze({ small: 420, large: 760 });
export const ZOOM_MIN = 0.25;
export const ZOOM_MAX = 8;

export function newRoleplayImage() {
  return { src: "", zoom: false, fit: "contain", size: "auto", card: false, title: "name", titleText: "", table: false };
}

/** A path or address safe to put in an <img src>: no scripts, only image data. */
export function safeImageSrc(src) {
  if (typeof src !== "string" || !src.trim() || src.length > RP_SRC_MAX) return false;
  const s = src.trim().toLowerCase();
  if (/^[a-z][a-z0-9+.-]*:/.test(s)) return s.startsWith("http:") || s.startsWith("https:") || s.startsWith("data:image/");
  return true;
}

export function validateRoleplay(rp, err) {
  if (rp === undefined || rp === null) return;
  if (!isPlainObject(rp)) return err("roleplay", "roleplay settings");
  // Board 96: the journal this item opens (a book, a photograph, a map).
  if (rp.journal !== undefined && rp.journal !== null && !(typeof rp.journal === "string" && rp.journal.length <= 300)) err("roleplay.journal", "pick a journal");
  const img = rp.image;
  if (img === undefined || img === null) return;
  if (!isPlainObject(img)) return err("roleplay.image", "image settings");
  if (typeof img.src !== "string" || img.src.length > RP_SRC_MAX) err("roleplay.image.src", `a picture path up to ${RP_SRC_MAX} characters`);
  else if (img.src.trim() && !safeImageSrc(img.src)) err("roleplay.image.src", "a picture file or web address");
  for (const k of ["zoom", "card", "table"]) if (typeof img[k] !== "boolean") err(`roleplay.image.${k}`, "on or off");
  if (!RP_FIT.includes(img.fit)) err("roleplay.image.fit", "whole picture or fill the window");
  if (!RP_SIZE.includes(img.size)) err("roleplay.image.size", "picture's size, small or large");
  if (!RP_TITLE.includes(img.title)) err("roleplay.image.title", "item name, none or custom");
  if (typeof img.titleText !== "string" || img.titleText.length > RP_TITLE_MAX) err("roleplay.image.titleText", `text up to ${RP_TITLE_MAX} characters`);
}

/** Board 96: the journal this item opens on double-click (uuid), or null. */
export const roleplayJournal = (rules) => (typeof rules?.roleplay?.journal === "string" && rules.roleplay.journal ? rules.roleplay.journal : null);

/** The picture this item shows instead of its sheet, or null (off, no picture yet, or damaged). */
export function roleplayImage(rules) {
  const img = rules?.roleplay?.image;
  if (!isPlainObject(img)) return null;
  const errors = [];
  validateRoleplay({ image: img }, (f, m) => errors.push(`${f}: ${m}`));
  return errors.length || !img.src.trim() ? null : img;
}

/** The window title: the item's name, nothing, or the GM's text (empty custom text falls back to the name). */
export function roleplayTitle(img, itemName) {
  if (img.title === "none") return "";
  if (img.title === "custom" && img.titleText.trim()) return img.titleText.trim();
  return itemName ?? "";
}

/**
 * The window's size for a picture. natural: the picture's own size; screen: the space available.
 * "auto" keeps the picture's size, shrunk to stay on screen; small/large set the width and keep the shape.
 */
export function pictureWindowSize(size, natural, screen, chrome = 0) {
  const nw = natural?.w > 0 ? natural.w : 600;
  const nh = natural?.h > 0 ? natural.h : 400;
  const maxW = Math.max(200, Math.floor((screen?.w ?? 1600) * 0.9));
  const maxH = Math.max(150, Math.floor((screen?.h ?? 900) * 0.85) - chrome);
  const wanted = RP_WIDTH[size] ?? nw;
  const scale = Math.min(wanted / nw, maxW / nw, maxH / nh);
  return { width: Math.max(160, Math.round(nw * scale)), height: Math.max(100, Math.round(nh * scale)) + chrome };
}

/** One zoom step in or out (×1.25), kept between ZOOM_MIN and ZOOM_MAX. */
export function zoomStep(zoom, dir) {
  const next = dir > 0 ? zoom * 1.25 : zoom / 1.25;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(next * 1000) / 1000));
}

/** Zooming around a point (the cursor) keeps that point of the picture under it. */
export function zoomAt(view, nextZoom, at) {
  const k = nextZoom / view.zoom;
  return { zoom: nextZoom, x: at.x - (at.x - view.x) * k, y: at.y - (at.y - view.y) * k };
}

/** A "show to the table" message, checked when it arrives (from any player); null when it is not one. */
export function readTableShow(msg) {
  if (!isPlainObject(msg) || msg.kind !== "rp-show") return null;
  if (!safeImageSrc(msg.src)) return null;
  const text = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
  return { kind: "rp-show", id: text(msg.id, 40) || "x", src: msg.src.trim(), title: text(msg.title, RP_TITLE_MAX), by: text(msg.by, 80), zoom: msg.zoom === true, fit: RP_FIT.includes(msg.fit) ? msg.fit : "contain" };
}
