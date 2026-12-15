import { isPlainObject } from "../deep.mjs";

/**
 * Bound summons (owner 2026-12-13). Pure.
 * The GM drops an actor into a character's Summons space (inventory tab, under Skills): a copy of it is made for that
 * character and bound to it. The player owns it (its sheet, its points), drags it onto the map to call it, and sends
 * it back from its token. One copy of a summon is on the map at a time.
 * Character flag `companions` = { schemaVersion, list: [actor uuid] }
 * Companion actor flag `boundTo` = the character's actor uuid.
 */
export const COMPANIONS_VERSION = 1;
export const COMPANIONS_MAX = 12;
const UUID = /^Actor\.[A-Za-z0-9]{16}$/;

export function readCompanions(raw) {
  if (!isPlainObject(raw) || raw.schemaVersion !== COMPANIONS_VERSION || !Array.isArray(raw.list)) return { schemaVersion: COMPANIONS_VERSION, list: [] };
  return { schemaVersion: COMPANIONS_VERSION, list: [...new Set(raw.list.filter((u) => typeof u === "string" && UUID.test(u)))].slice(0, COMPANIONS_MAX) };
}
export const addCompanion = (raw, uuid) => readCompanions({ ...readCompanions(raw), list: [...readCompanions(raw).list, uuid] });
export const dropCompanion = (raw, uuid) => { const v = readCompanions(raw); return { ...v, list: v.list.filter((u) => u !== uuid) }; };

/** Whether a user may call or send back this companion: its owner, bound to the character the list belongs to. */
export function mayCommand({ isGM, ownsCompanion, boundTo, character }) {
  if (!boundTo || boundTo !== character) return false;
  return isGM === true || ownsCompanion === true;
}

/**
 * One row of the Summons space. c: { uuid, name, img, hp: { value, max } | null, statuses: [name], out (on a map) }
 * → { uuid, name, img, hp: { text, pct, low } | null, status, out }
 */
export function companionRow(c) {
  const hp = c.hp && c.hp.max > 0 ? { text: `${c.hp.value}/${c.hp.max}`, pct: Math.max(0, Math.min(100, Math.round((c.hp.value / c.hp.max) * 100))), low: c.hp.value / c.hp.max <= 0.33 } : null;
  return { uuid: c.uuid, name: c.name, img: c.img, hp, status: (c.statuses ?? []).filter(Boolean).slice(0, 3).join(" · "), out: c.out === true };
}

/** Where a called token goes: its top-left corner, so its middle is on the drop point, snapped to the grid. */
export function tokenCorner(point, { size, w = 1, h = 1 }) {
  return { x: Math.round((point.x - (w * size) / 2) / size) * size, y: Math.round((point.y - (h * size) / 2) / size) * size };
}
