import { isPlainObject } from "../deep.mjs";

/**
 * Map buttons (board 105 A, owner 2026-12-01): an area drawn on the map (a Region of the zone kind "button") that makes
 * something in the map art interactive. Pure.
 * Region flag `button` = { schemaVersion, does, target, storage: { item, record }, looks, text, sub, icon, shows, near,
 *   use, reach }
 * - does: "storage" (a hidden, locked ground chest at the button's centre, made from a container item: storage.item is
 *   the world item uuid, storage.record the ground record id) | "board" | "journal" (target: a JournalEntry id) |
 *   "picture" (target: an image path).
 * - looks: "spot" (nothing until the mouse is over it) | "marker" (icon + text) | "label" (text) | "outline".
 * - shows: "always" | "near" (one of the player's tokens within `near` feet) | "hover". The GM always sees buttons.
 * - use: "all" | "gm". reach: feet a token must be within to use it (null = the world's pickup distance).
 */
export const BUTTON_VERSION = 1;
export const BUTTON_DOES = Object.freeze(["storage", "board", "journal", "picture"]);
export const BUTTON_LOOKS = Object.freeze(["spot", "marker", "label", "outline"]);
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
    shows: one(f.shows, BUTTON_SHOWS, "always"), near: feet(f.near, 10), use: one(f.use, BUTTON_USE, "all"), reach: feet(f.reach, null)
  };
}

/** One setting changed in the Zones panel. Changing what it does clears the old target (a journal id is no picture). */
export function buttonEdit(flag, field, value) {
  const b = readButton(flag);
  if (field === "does") return readButton({ ...b, does: value, target: "" });
  if (field === "near" || field === "reach") return readButton({ ...b, [field]: value === "" ? null : Number(value) });
  if (field === "storageItem") return readButton({ ...b, storage: { item: value, record: "" } });
  if (field === "storageRecord") return readButton({ ...b, storage: { ...b.storage, record: value } });
  return readButton({ ...b, [field]: value });
}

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
  if (b.does === "storage" && !b.storage.record) return "not-ready";
  if ((b.does === "board" || b.does === "journal" || b.does === "picture") && !b.target) return "not-ready";
  // Storage reach is checked again by the GM when the chest opens (bag access); this one only saves a round trip.
  if (nearest > (b.reach ?? pickup)) return "too-far";
  return null;
}

/** What the marker / label says: its own text, else the zone's name. */
export const buttonText = (b, regionName) => b.text || regionName || "";
