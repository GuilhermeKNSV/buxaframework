import { readPlace } from "./places.mjs";
import { readZone } from "./zones.mjs";

/**
 * Zones of a scene (board 98, owner 2026-11-29). Pure.
 * A zone is a Foundry Region with a Buxa flag. Teleport zones keep their own flag (`zone`, core/scene/zones); the other
 * kinds use the flag `area` on the RegionDocument: { schemaVersion: 1, kind: "roleplay" | "forbidden" | "shop" }.
 * - roleplay: a token inside it can only move (inventory, item use, skills, hotbar and attack rolls refused; GM exempt).
 * - forbidden: walking in is refused before the token enters (black flash, the GM is told). Teleports get in.
 * - shop: ground items inside it are for sale (price on the loot record, services/shop).
 * - named (board 99): entering shows the place's name on the mover's screen (area.named, readNamed).
 * - place (2026-12-26): a city's group lives here; its outline shows while Alt is held (area.place, core/scene/places).
 * Map buttons (board 105) are no longer zones (owner 2026-12-02): they live on the scene (core/scene/buttons); old button
 *   zones are converted when the GM opens their scene (ui/scene/buttons-setup).
 * A region with `area.kind = "teleport"` is a teleport zone not linked yet (drawn from the Zones tool).
 */
export const AREA_VERSION = 1;
export const AREA_KINDS = Object.freeze(["roleplay", "forbidden", "shop", "teleport", "named", "place"]);
export const NAMED_STYLES = Object.freeze(["center", "corner", "cinematic"]);
export const AREA_COLORS = Object.freeze({ roleplay: "#5fd08a", forbidden: "#e07a7a", shop: "#f2ca43", teleport: "#7cc8ff", fall: "#ff8a4a", named: "#c8a0ff", place: "#d9b45b", button: "#ff9f5a" });

/** The `area` flag, read safely (unknown versions or kinds are ignored, ADR 0001). */
export function readArea(flag) {
  if (!flag || typeof flag !== "object" || flag.schemaVersion !== AREA_VERSION || !AREA_KINDS.includes(flag.kind)) return null;
  if (flag.kind === "named") return { kind: "named", named: readNamed(flag.named) };
  return flag.kind === "place" ? { kind: "place", place: readPlace(flag.place) } : { kind: flag.kind };
}

/**
 * Board 99: a Named zone's announcement. { title, subtitle, style, color, seconds, sound, once }
 * title "" = the region's name. once: only the first time this player enters it.
 */
export function readNamed(n) {
  const o = n && typeof n === "object" ? n : {};
  const text = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const sec = Number(o.seconds);
  return {
    title: text(o.title, 80), subtitle: text(o.subtitle, 120),
    style: NAMED_STYLES.includes(o.style) ? o.style : "center",
    color: typeof o.color === "string" && /^#[0-9a-fA-F]{6}$/.test(o.color) ? o.color : "#f2e6c8",
    seconds: Number.isFinite(sec) ? Math.min(12, Math.max(1.5, sec)) : 4,
    sound: text(o.sound, 400), once: o.once === true
  };
}

/** What a region is: "teleport" (linked or not), "fall" (drawn in the map editor), "roleplay", "forbidden", "shop", or null (a plain region). */
export function kindOfRegion(flags) {
  // A trapdoor is its own thing (core/mapping/trapdoors), also while it is open and lets tokens fall.
  if (flags?.mapping?.kind === "trapdoor") return null;
  const zone = readZone(flags?.zone);
  if (zone) return zone.level ? "fall" : "teleport";
  return readArea(flags?.area)?.kind ?? null;
}

export const areaFlag = (kind, extra = {}) => ({ schemaVersion: AREA_VERSION, kind, ...(kind === "named" ? { named: readNamed(extra.named) } : kind === "place" ? { place: readPlace(extra.place) } : {}) });

/**
 * Points along a path, every `step` pixels (and every waypoint), to test against forbidden zones.
 * points: [{ x, y, elevation, displace }] (centers). A "displace" step (a teleport) is never tested, and neither is
 * the path leading to it. → [{ x, y, elevation }]
 */
export function samplePath(points, step) {
  const out = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (b.displace) continue;
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.max(1, Math.ceil(d / Math.max(1, step)));
    for (let k = 1; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n, elevation: b.elevation ?? 0 });
  }
  return out;
}

/**
 * The first forbidden zone a walk would enter. start: whether the token already stands in it (then leaving and
 * moving inside it is allowed). zones: [{ id, test(point) → bool, inside: bool }] → zone id | null
 */
export function firstForbidden(samples, zones) {
  for (const z of zones) {
    if (z.inside) continue;
    if (samples.some((p) => z.test(p))) return z.id;
  }
  return null;
}

/**
 * Where a walk first steps into a fall: → { i, t, x, y } (leg i of `points`, how far along it 0–1, the center there) | null.
 * points: [{ x, y, elevation, over }] centers; over: that leg passes above (flying, jumping, a teleport).
 */
export function firstDrop(points, step, test) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (b.over) continue;
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / Math.max(1, step)));
    for (let k = 1; k <= n; k++) { const t = k / n, p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, elevation: b.elevation ?? 0 }; if (test(p)) return { i, t, x: p.x, y: p.y }; }
  }
  return null;
}
