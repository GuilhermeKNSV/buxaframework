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

/*
 * Across scenes (owner 2026-12-05): a zone's `to` is a region id in the same scene (as before) or a Region UUID
 * ("Scene.<id>.Region.<id>") in another one. Inside the drawer every link is handled as a full UUID; it is stored
 * short again when it stays in the region's own scene, so old zones read exactly as before.
 */
const REGION_UUID = /^Scene\.([A-Za-z0-9]{1,64})\.Region\.([A-Za-z0-9]{1,64})$/;

/** { sceneId, regionId } of a Region UUID, or null. */
export function parseRegionUuid(uuid) {
  const m = REGION_UUID.exec(String(uuid ?? ""));
  return m ? { sceneId: m[1], regionId: m[2] } : null;
}

/** A zone link as a full Region UUID, seen from a region in `sceneId`. */
export const zoneRef = (to, sceneId) => (!to ? "" : parseRegionUuid(to) ? to : `Scene.${sceneId}.Region.${to}`);

/** A full Region UUID as stored on a region in `sceneId`: short when it is in the same scene. */
export function storedRef(uuid, sceneId) {
  const p = parseRegionUuid(uuid);
  return p && p.sceneId === sceneId ? p.regionId : uuid;
}

/** Whether a zone on a region in `sceneId` leads to another scene. */
export const crossScene = (zone, sceneId) => Boolean(zone?.to) && parseRegionUuid(zoneRef(zone.to, sceneId))?.sceneId !== sceneId;

/**
 * linkPlan across scenes. all: Map regionUuid → { sceneId, zone } (zone as stored). aUuid: the region being saved;
 * next: its new flag (to: id or UUID, seen from A's scene) or undefined. → { [regionUuid]: flag | undefined }, each flag's
 * `to` stored as seen from its own region's scene.
 */
export function linkPlanAcross(all, aUuid, next) {
  const norm = new Map([...all].map(([u, r]) => [u, { zone: r.zone ? { ...r.zone, to: zoneRef(r.zone.to, r.sceneId) } : null }]));
  const aScene = all.get(aUuid)?.sceneId;
  const writes = linkPlan(norm, aUuid, next ? { ...next, to: zoneRef(next.to, aScene) } : undefined);
  const out = {};
  for (const [u, flag] of Object.entries(writes)) out[u] = flag ? { ...flag, to: storedRef(flag.to, all.get(u)?.sceneId) } : undefined;
  return out;
}

/**
 * The drawer's "Goes to" list: this scene's regions first, then each other scene that has regions.
 * scenes: [{ id, name, regions: [{ id, name }] }] · here: this scene's id · self: the region being edited
 * → [{ label, here, opts: [{ value, name }] }] (value: a region id here, a Region UUID elsewhere)
 */
export function zoneTargets(scenes, here, self, hereLabel) {
  const groups = [];
  for (const s of scenes) {
    const opts = s.regions.filter((r) => !(s.id === here && r.id === self)).map((r) => ({ value: s.id === here ? r.id : `Scene.${s.id}.Region.${r.id}`, name: r.name }));
    if (opts.length) groups.push({ label: s.id === here ? hereLabel : s.name, here: s.id === here, opts });
  }
  return groups.sort((a, b) => Number(b.here) - Number(a.here) || a.label.localeCompare(b.label));
}

/** Who follows a token to another scene: the user who moved it, and players who were only watching it (Foundry's rule). */
// Owner 2026-12-15 ("players get stuck with an infinite black screen"): the mover is never pulled; their own client
// opens the other map (core's pull is dropped while a map loads, and viewedScene can be late, leaving them behind).
export function usersToPull(users, { sceneId, mover, observes, ownsOtherHere }) {
  return users.filter((u) => u.active && !u.isGM && u.id !== mover && u.viewedScene === sceneId && observes(u) && !ownsOtherHere(u)).map((u) => u.id);
}

/**
 * Owner 2026-12-15: a teleport zone with no name of its own gets "Go to <the other map>" when it is linked. "No name of
 * its own" is empty, Foundry's "Region…", or the name the Zones tool gave it ("Teleport 3", any kind's label + number).
 * kindLabels: the kinds' names in this language.
 */
export function isDefaultZoneName(name, kindLabels = []) {
  const n = String(name ?? "").trim();
  if (!n || /^Region(\s+\d+)?$/i.test(n)) return true;
  return kindLabels.some((k) => k && new RegExp(`^${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s+\\d+)?$`, "i").test(n));
}
