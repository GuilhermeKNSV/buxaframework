import { isPlainObject } from "../deep.mjs";

/**
 * Map buttons (board 105 A, owner 2026-12-01; owner 2026-12-22: just a button, no area and no lock): a small plate that
 * stands on the map and opens something when clicked. Pure.
 * button = { schemaVersion, does, target, storage: { item, record }, looks, text, sub, icon, shows, near, use, reach }
 * - does: "storage" (a hidden, locked ground chest under the button, made from a container item: storage.item is
 *   the world item uuid, storage.record the ground record id) | "board" | "journal" (target: a JournalEntry id) |
 *   "picture" (target: an image path) | "shop" (its goods and prices: scene flag `shops`, core/economy/button-shop).
 * - looks: "marker" (icon + text) | "label" (text) | "icon".
 * - shows: "always" | "near" (one of the player's tokens within `near` feet) | "hover". The GM always sees buttons.
 * - use: "all" | "gm". reach: feet a token must be within to use it (null = the world's pickup distance).
 */
export const BUTTON_VERSION = 1;
export const BUTTON_DOES = Object.freeze(["shop", "storage", "board", "journal", "picture"]);
export const BUTTON_LOOKS = Object.freeze(["marker", "label", "icon"]);
export const BUTTON_SHOWS = Object.freeze(["always", "near", "hover"]);
export const BUTTON_USE = Object.freeze(["all", "gm"]);
export const BUTTON_LIMITS = Object.freeze({ text: 40, sub: 80, feet: [0, 500] });

const text = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const one = (v, list, d) => (list.includes(v) ? v : d);
const pic = (p) => (typeof p === "string" && p.length <= 500 && !/[<>"]|^\s|^(javascript|data):/i.test(p) ? p.trim() : "");
const ID = /^[A-Za-z0-9]{1,32}$/;
const feet = (v, d) => (v === null || v === "" || v === undefined ? d : Number.isFinite(Number(v)) ? Math.min(BUTTON_LIMITS.feet[1], Math.max(BUTTON_LIMITS.feet[0], Number(v))) : d);

/** The `button` flag, read safely (none or an unknown version: a new button's defaults). */
export function readButton(flag) {
  const f = isPlainObject(flag) && flag.schemaVersion === BUTTON_VERSION ? flag : {};
  const does = one(f.does, BUTTON_DOES, "storage");
  const s = isPlainObject(f.storage) ? f.storage : {};
  return {
    schemaVersion: BUTTON_VERSION, does,
    target: does === "picture" ? pic(f.target) : (typeof f.target === "string" && ID.test(f.target) ? f.target : ""),
    storage: { item: typeof s.item === "string" && s.item.length <= 200 ? s.item : "", record: typeof s.record === "string" && s.record.length <= 64 ? s.record : "" },
    looks: one(f.looks, BUTTON_LOOKS, "marker"), text: text(f.text, BUTTON_LIMITS.text), sub: text(f.sub, BUTTON_LIMITS.sub), icon: pic(f.icon),
    // "spot" (from when a button was an area) showed players nothing until the mouse was on it.
    shows: one(f.shows, BUTTON_SHOWS, "always") === "always" && f.looks === "spot" ? "hover" : one(f.shows, BUTTON_SHOWS, "always"), near: feet(f.near, 10), use: one(f.use, BUTTON_USE, "all"), reach: feet(f.reach, null)
  };
}

/** One setting changed in the GM drawer. Changing what it does clears the old target (a journal id is no picture). */
export function buttonEdit(flag, field, value) {
  const b = readButton(flag);
  if (field === "does") return readButton({ ...b, does: value, target: "" });
  if (field === "near" || field === "reach") return readButton({ ...b, [field]: value === "" ? null : Number(value) });
  if (field === "storageItem") return readButton({ ...b, storage: { item: value, record: "" } });
  if (field === "storageRecord") return readButton({ ...b, storage: { ...b.storage, record: value } });
  return readButton({ ...b, [field]: value });
}

/** Whether a click has something to open. */
export const buttonReady = (b) => (b.does === "shop" ? true : b.does === "storage" ? Boolean(b.storage.record) : Boolean(b.target));

/** Whether a button shows for this viewer. o: { isGM, nearest (feet to the closest own token, or Infinity), hover } */
export function buttonShows(b, { isGM = false, nearest = Infinity, hover = false } = {}) {
  if (isGM) return true;
  if (b.use === "gm") return false;
  if (b.shows === "near") return nearest <= b.near;
  if (b.shows === "hover") return hover;
  return true;
}

/** Why a click does nothing (null = it works). o: { isGM, nearest (feet), pickup (the world's pickup distance, feet) } */
export function buttonRefusal(b, { isGM = false, nearest = Infinity, pickup = 5 } = {}) {
  if (isGM) return null;
  if (b.use === "gm") return "gm-only";
  if (!buttonReady(b)) return "not-ready";
  // Storage reach is checked again by the GM when the chest opens (bag access); this one only saves a round trip.
  if (nearest > (b.reach ?? pickup)) return "too-far";
  return null;
}

/** What the marker / label says: its own text, else the button's name. */
export const buttonText = (b, name) => b.text || name || "";

// ── The scene's buttons (owner 2026-12-02: a button is an object on the map, not a zone) ─────────
/** Scene flag `buttons` = { schemaVersion, list: [button] }; button = the settings above plus { id, name, x, y (scene pixels: its middle) }. */
export const BUTTONS_LIMIT = 200;
const BID = /^[A-Za-z0-9]{1,32}$/;
const px = (v) => (Number.isFinite(Number(v)) ? Math.min(100000, Math.max(-100000, Math.round(Number(v)))) : 0);
// Before 2026-12-22 a button was an area: a corner with a size (w, h). It now stands in the middle of it.
const half = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) / 2 : 0);

export function readSceneButton(raw) {
  if (!isPlainObject(raw) || !BID.test(raw.id ?? "")) return null;
  return { ...readButton({ ...raw, schemaVersion: BUTTON_VERSION }), id: raw.id, name: text(raw.name, 60) || "Button", x: px(px(raw.x) + half(raw.w)), y: px(px(raw.y) + half(raw.h)), ...(BID.test(raw.map ?? "") ? { map: raw.map } : {}) };
}
/** In an atlas a button shows on its own map only. maps: the scene's (core/mapping/build readMaps) · level: the one on screen */
export function buttonsOn(list, maps, level) {
  const here = maps.find((m) => m.levels.includes(level))?.id;
  return here ? list.filter((b) => !b.map || b.map === here || !maps.some((m) => m.id === b.map)) : list;
}

export function readSceneButtons(flag) {
  const f = isPlainObject(flag) && flag.schemaVersion === BUTTON_VERSION ? flag : {};
  const seen = new Set();
  return (Array.isArray(f.list) ? f.list : []).map(readSceneButton).filter((b) => b && !seen.has(b.id) && seen.add(b.id)).slice(0, BUTTONS_LIMIT);
}

const wrap = (list) => ({ schemaVersion: BUTTON_VERSION, list });
/** A new button at a point. → { flag, id } */
export function addSceneButton(list, { id, name, at, map }) {
  return { flag: wrap([...list, readSceneButton({ id, name, x: at.x, y: at.y, map })].slice(0, BUTTONS_LIMIT)), id };
}
/** Settings fields go through buttonEdit (its rules for does / target / storage); the place ("move") and the name too. */
export function editSceneButton(list, id, field, value) {
  return wrap(list.map((b) => {
    if (b.id !== id) return b;
    if (field === "move") return readSceneButton({ ...b, x: value.x, y: value.y });
    if (field === "name") return readSceneButton({ ...b, name: text(value, 60) || b.name });
    return readSceneButton({ ...b, ...buttonEdit(b, field, value), id: b.id, name: b.name, x: b.x, y: b.y });
  }));
}
export const removeSceneButton = (list, id) => wrap(list.filter((b) => b.id !== id));
/** A button zone made before buttons left the Zones panel → a scene button in its middle, with its settings. */
export const buttonFromZone = (id, name, bounds, flag) => readSceneButton({ ...flag, id, name, x: bounds.x, y: bounds.y, w: bounds.width, h: bounds.height });
/** Where a button stands (its chest sits there too). */
export const buttonPoint = (b) => ({ x: b.x, y: b.y });
/** Scene pixels from a point to the grid space the button stands on (0 on it). */
export const buttonGap = (b, p, size = 100) => Math.hypot(Math.max(0, Math.abs(p.x - b.x) - size / 2), Math.max(0, Math.abs(p.y - b.y) - size / 2));
/** Whether a ground record is a button's hidden chest: the button stands for it, so the map draws only the button. */
export const isButtonChest = (list, record) => record.invisible === true && list.some((b) => b.does === "storage" && b.storage.record === record.id);
/** The Storage button players may use that opens this ground record, or null. list: readSceneButtons(flag). */
export const storageButtonOf = (list, recordId) => list.find((b) => b.does === "storage" && b.use !== "gm" && b.storage.record === recordId) ?? null;
