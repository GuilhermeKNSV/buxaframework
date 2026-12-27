import { sceneLookOf } from "../items/looks.mjs";
import { clampInside, centerOf } from "./records.mjs";

/**
 * Where a ground item is on a map with floors, and storage fixed to the map (Buxa Mapping plan, decision 19). Pure.
 * record.level: the Scene Level it lies on. Records from before floors have none: they are on every floor.
 * record.pinned: a bag, chest or crate that is part of the map. Nobody drags it or picks it up until the GM frees it.
 */
/** levels: { has(id) }. A floor that no longer exists counts as "every floor", so nothing on it is ever lost from sight. */
export const floorOf = (rec, levels) => (typeof rec?.level === "string" && levels?.has?.(rec.level) ? rec.level : null);
export const sameFloor = (a, b) => !a || !b || a === b;

export const isStorage = (data) => { const c = data?.flags?.buxaframework?.item?.storage?.compartments; return Array.isArray(c) && c.length > 0; };

/** The item's picture as it lies on the map: its middle, size and turn. aspect: width / height of the picture. */
export function drawnBox(rec, aspect = 1) {
  const look = rec.look ?? sceneLookOf(rec.data?.flags?.buxaframework?.item), side = rec.size * 0.8 * (look.scale / 100), c = centerOf(rec);
  return { x: c.x + (look.x / 100) * rec.size, y: c.y + (look.y / 100) * rec.size, w: side * Math.min(1, aspect), h: side * Math.min(1, 1 / aspect), rot: look.rot };
}
export function boxCorners({ x, y, w, h, rot }) {
  const a = (rot * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => ({ x: x + (i * w * cos - j * h * sin) / 2, y: y + (i * w * sin + j * h * cos) / 2 }));
}
export function inBox(b, p) {
  const a = (-b.rot * Math.PI) / 180, dx = p.x - b.x, dy = p.y - b.y;
  return Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) <= b.w / 2 && Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) <= b.h / 2;
}
/** The spot of an item a token has to reach: for fixed storage the nearest point of its picture (a big crate is opened from its side). */
export function reachPoint(rec, from) {
  if (!rec.pinned) return centerOf(rec);
  const b = drawnBox(rec), a = (b.rot * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a), dx = from.x - b.x, dy = from.y - b.y;
  const u = Math.max(-b.w / 2, Math.min(b.w / 2, dx * cos + dy * sin)), v = Math.max(-b.h / 2, Math.min(b.h / 2, dy * cos - dx * sin));
  return { x: b.x + u * cos - v * sin, y: b.y + u * sin + v * cos };
}

const num = (v, lo, hi) => (Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v) : null);
/** Item data with its size (%) and turn (degrees) on the map changed; null for an item without Buxa rules. */
export function withLook(data, look) {
  const f = data?.flags?.buxaframework;
  if (!f?.item) return null;
  const next = {};
  for (const [k, lo, hi] of [["scale", 20, 400], ["rot", -180, 180], ["x", -100, 100], ["y", -100, 100]]) if (look[k] !== undefined) { const v = num(look[k], lo, hi); if (v !== null) next[k] = v; }
  return { ...data, flags: { ...data.flags, buxaframework: { ...f, item: { ...f.item, scene: { ...(f.item.scene ?? {}), ...next } } } } };
}
export const turned = (deg) => ((((deg + 180) % 360) + 360) % 360) - 180;

/** What an undo must not throw away: how many there are, what is inside, whether it was unlocked. */
export function contentMark(rec) {
  const { item: _look, ...own } = rec.data?.flags?.buxaframework ?? {}, s = JSON.stringify([rec.quantity, own]);
  let h = 5381;
  for (let i = 0; i < s.length; i += 1) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return `${s.length}.${h}`;
}

/** An edit of the map's items: { id, x?, y? (the middle), scale?, rot?, pinned?, level? } → the record changed, or null. */
export function editedRecord(rec, change, { rect, levels }) {
  const next = { ...rec, rev: (rec.rev ?? 0) + 1 };
  if (Number.isFinite(change.x) && Number.isFinite(change.y)) { const p = clampInside(change, rec.size, rect); next.x = p.x - rec.size / 2; next.y = p.y - rec.size / 2; }
  if (change.level !== undefined && levels?.has?.(change.level)) next.level = change.level;
  if (typeof change.pinned === "boolean") { if (change.pinned && !isStorage(rec.data)) return null; next.pinned = change.pinned; }
  if (change.scale !== undefined || change.rot !== undefined) next.data = withLook(rec.data, change) ?? rec.data;
  return next;
}
