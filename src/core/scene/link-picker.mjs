import { zoneRef } from "./zones.mjs";

/**
 * Teleport link picker (board 115 B, owner 2026-12-05: "a pain to connect multiple from different scenes with just the
 * name"). Maps on the left, the chosen map's picture with its zones drawn on it; a click links. Pure.
 *
 * scenes: [{ id, name, img, rect: { x, y, width, height }, regions: [{ uuid, name, shapes, kind, zone }] }]
 *   kind: kindOfRegion (teleport | roleplay | … | null) · zone: readZone result or null (its `to` as stored)
 */

/** A shape's bounding box in scene pixels (Foundry V14 shape data), or null for shapes without one (token). */
export function shapeBounds(s) {
  if (!s || typeof s !== "object") return null;
  const n = (v) => (Number.isFinite(v) ? v : 0);
  if (s.type === "rectangle") {
    const w = Math.max(0, n(s.width));
    const h = Math.max(0, n(s.height));
    return { x: n(s.x) - n(s.anchorX) * w, y: n(s.y) - n(s.anchorY) * h, w, h };
  }
  if (s.type === "circle") return { x: n(s.x) - n(s.radius), y: n(s.y) - n(s.radius), w: 2 * n(s.radius), h: 2 * n(s.radius) };
  if (s.type === "ellipse") return { x: n(s.x) - n(s.radiusX), y: n(s.y) - n(s.radiusY), w: 2 * n(s.radiusX), h: 2 * n(s.radiusY) };
  if (s.type === "polygon" && Array.isArray(s.points) && s.points.length >= 4) {
    const xs = s.points.filter((_, i) => i % 2 === 0);
    const ys = s.points.filter((_, i) => i % 2 === 1);
    // Points are scene coordinates; origin is only the pivot (common/data/data.mjs PolygonShapeData).
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }
  // Lines, cones and the like: their starting point.
  if (Number.isFinite(s.x) && Number.isFinite(s.y) && s.type !== "token") return { x: s.x, y: s.y, w: 0, h: 0 };
  return null;
}

/** Where a region sits on the map picture, in % of the scene rectangle (clipped; at least a small target). */
export function regionBox(shapes, rect, min = 3) {
  const boxes = (shapes ?? []).map(shapeBounds).filter(Boolean);
  if (!boxes.length || !(rect?.width > 0) || !(rect?.height > 0)) return null;
  const x0 = Math.min(...boxes.map((b) => b.x));
  const y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w));
  const y1 = Math.max(...boxes.map((b) => b.y + b.h));
  const pct = (v, o, size) => ((v - o) / size) * 100;
  let left = pct(x0, rect.x, rect.width);
  let top = pct(y0, rect.y, rect.height);
  let width = pct(x1, rect.x, rect.width) - left;
  let height = pct(y1, rect.y, rect.height) - top;
  if (width < min) { left -= (min - width) / 2; width = min; }
  if (height < min) { top -= (min - height) / 2; height = min; }
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  left = clamp(left, 0, 100 - Math.min(width, 100));
  top = clamp(top, 0, 100 - Math.min(height, 100));
  const r = (v) => Math.round(v * 100) / 100;
  return { left: r(left), top: r(top), width: r(Math.min(width, 100)), height: r(Math.min(height, 100)) };
}

/** A region the link may go to: a teleport zone (linked or not) or a plain region (it becomes one). */
export const linkable = (region) => region.kind === "teleport" || region.kind === null || region.kind === undefined;

const fold = (s) => String(s ?? "").toLocaleLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/**
 * The picker's view. here: the scene of the zone being linked · self: its Region UUID · query: the search box ·
 * pick: the map chosen on the left (null: the one the zone links to now, else this map).
 * → { maps: [{ id, name, img, count, here, on }], map: { id, name, img, aspect } | null,
 *     zones: [{ uuid, name, box, self, linkedTo: uuid | "", current, match }] }
 */
export function pickerView(scenes, { here, self, current = "", query = "", pick = null }) {
  const q = fold(query).trim();
  const zonesOf = (s) => (s.regions ?? []).filter(linkable);
  const hit = (s) => !q || fold(s.name).includes(q) || zonesOf(s).some((r) => fold(r.name).includes(q));
  const ordered = [...scenes].sort((a, b) => (a.id === here ? -1 : b.id === here ? 1 : 0));
  const shown = ordered.filter(hit);
  const curScene = current ? scenes.find((s) => (s.regions ?? []).some((r) => r.uuid === current))?.id : null;
  const chosenId = [pick, curScene, here].find((id) => id && shown.some((s) => s.id === id)) ?? shown[0]?.id ?? null;
  const chosen = scenes.find((s) => s.id === chosenId) ?? null;
  const maps = shown.map((s) => ({ id: s.id, name: s.name, img: s.img ?? "", count: zonesOf(s).filter((r) => r.uuid !== self).length, here: s.id === here, on: s.id === chosenId }));
  if (!chosen) return { maps, map: null, zones: [] };
  const zones = zonesOf(chosen).map((r) => {
    const linkedTo = r.zone?.to ? zoneRef(r.zone.to, chosen.id) : "";
    return { uuid: r.uuid, name: r.name, box: regionBox(r.shapes, chosen.rect), self: r.uuid === self, linkedTo, current: r.uuid === current, match: Boolean(q) && fold(r.name).includes(q) };
  });
  const aspect = chosen.rect?.width > 0 && chosen.rect?.height > 0 ? Math.round((chosen.rect.width / chosen.rect.height) * 1000) / 1000 : 16 / 9;
  return { maps, map: { id: chosen.id, name: chosen.name, img: chosen.img ?? "", aspect }, zones };
}
