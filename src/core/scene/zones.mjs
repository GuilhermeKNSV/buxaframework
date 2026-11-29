/**
 * Teleport zones (owner 2026-11-29, board 93 A, kept simple): a Foundry Region the GM drew becomes a Buxa zone
 * through one module flag. A token that stops inside it either gets asked ("ask") or sees a button over it
 * ("button"); yes moves it to the linked zone in the same scene, optionally behind a black screen. Pure.
 *
 * Flag `zone` on the RegionDocument: { schemaVersion: 1, to: regionId, type: "ask"|"button", text, button, fade }
 */
export const ZONE_VERSION = 1;
export const ZONE_TYPES = ["ask", "button"];
const MAX_TEXT = 120;

const clip = (v) => (typeof v === "string" ? v.trim().slice(0, MAX_TEXT) : "");

/** The zone settings stored on a region, or null when it is not a zone (unknown versions are ignored, ADR 0001). */
export function readZone(flag) {
  if (!flag || typeof flag !== "object" || flag.schemaVersion !== ZONE_VERSION) return null;
  if (typeof flag.to !== "string" || !flag.to) return null;
  return {
    to: flag.to,
    type: ZONE_TYPES.includes(flag.type) ? flag.type : "ask",
    text: clip(flag.text),
    button: clip(flag.button),
    fade: flag.fade === true
  };
}

/** The flag to store for a zone from a form (strings from FormData); `to: ""` means "not a zone". */
export function zoneFromForm(input) {
  const to = typeof input?.to === "string" ? input.to : "";
  if (!to) return undefined;
  return {
    schemaVersion: ZONE_VERSION, to,
    type: ZONE_TYPES.includes(input.type) ? input.type : "ask",
    text: clip(input.text), button: clip(input.button),
    fade: input.fade === true || input.fade === "on" || input.fade === "true"
  };
}

/**
 * Linking A → B links B → A too (the stairs work both ways). B keeps its own type and texts when it already is a
 * zone; a fresh B copies A's. The zone B pointed at before loses its link when it pointed back at B.
 * regions: Map id → { zone } (zone = readZone result or null). Returns { [regionId]: flag | undefined } to write.
 */
export function linkPlan(regions, aId, next) {
  const writes = { [aId]: next };
  const before = regions.get(aId)?.zone ?? null;
  // A stops pointing at its old partner: that partner forgets A when it pointed back.
  if (before && before.to !== next?.to) {
    const old = regions.get(before.to)?.zone;
    if (old && old.to === aId) writes[before.to] = undefined;
  }
  if (next?.to && next.to !== aId && regions.has(next.to)) {
    const b = regions.get(next.to).zone;
    // B leaves its own old partner (when that partner pointed back at B).
    if (b && b.to !== aId) {
      const bOld = regions.get(b.to)?.zone;
      if (bOld && bOld.to === next.to && b.to !== aId) writes[b.to] = undefined;
    }
    writes[next.to] = b
      ? { schemaVersion: ZONE_VERSION, to: aId, type: b.type, text: b.text, button: b.button, fade: b.fade }
      : { ...next, to: aId };
  }
  return writes;
}

/** Zones the token just stepped into (inside now, not inside before). */
export function enteredZones(before, now) {
  return [...now].filter((id) => !before.has(id));
}

/** Zones the token just left. */
export function leftZones(before, now) {
  return [...before].filter((id) => !now.has(id));
}

/** Where the token lands: the same spot relative to the zone it left (core "relative" placement), clamped 0–1. */
export function relativeOffset(center, bounds) {
  const f = (v) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0.5));
  return { x: f((center.x - bounds.x) / bounds.width), y: f((center.y - bounds.y) / bounds.height) };
}

/** The drawer's list: every region of the scene, zones first, by name. */
export function zoneRows(regions, nameOf) {
  return [...regions.entries()]
    .map(([id, r]) => ({ id, name: nameOf(id), zone: r.zone, toName: r.zone ? nameOf(r.zone.to) : "" }))
    .sort((a, b) => Number(Boolean(b.zone)) - Number(Boolean(a.zone)) || a.name.localeCompare(b.name));
}
