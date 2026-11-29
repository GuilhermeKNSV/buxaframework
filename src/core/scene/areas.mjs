import { readZone } from "./zones.mjs";

/**
 * Zones of a scene (board 98, owner 2026-11-29). Pure.
 * A zone is a Foundry Region with a Buxa flag. Teleport zones keep their own flag (`zone`, core/scene/zones); the other
 * kinds use the flag `area` on the RegionDocument: { schemaVersion: 1, kind: "roleplay" | "forbidden" | "shop" }.
 * - roleplay: a token inside it can only move (inventory, item use, skills, hotbar and attack rolls refused; GM exempt).
 * - forbidden: walking in is refused before the token enters (black flash, the GM is told). Teleports get in.
 * - shop: ground items inside it are for sale (price on the loot record, services/shop).
 * A region with `area.kind = "teleport"` is a teleport zone not linked yet (drawn from the Zones tool).
 */
export const AREA_VERSION = 1;
export const AREA_KINDS = Object.freeze(["roleplay", "forbidden", "shop", "teleport"]);
export const AREA_COLORS = Object.freeze({ roleplay: "#5fd08a", forbidden: "#e07a7a", shop: "#f2ca43", teleport: "#7cc8ff" });

/** The `area` flag, read safely (unknown versions or kinds are ignored, ADR 0001). */
export function readArea(flag) {
  if (!flag || typeof flag !== "object" || flag.schemaVersion !== AREA_VERSION || !AREA_KINDS.includes(flag.kind)) return null;
  return { kind: flag.kind };
}

/** What a region is: "teleport" (linked or not), "roleplay", "forbidden", "shop", or null (a plain region). */
export function kindOfRegion(flags) {
  if (readZone(flags?.zone)) return "teleport";
  return readArea(flags?.area)?.kind ?? null;
}

export const areaFlag = (kind) => ({ schemaVersion: AREA_VERSION, kind });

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
