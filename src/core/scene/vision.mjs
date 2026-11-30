import { isPlainObject } from "../deep.mjs";

/**
 * Default token vision per kind of actor (owner 2026-11-30). Pure.
 * World setting `visionDefaults` = { schemaVersion, kinds: { [kind]: { range, angle } } }; a missing or null value
 * means "leave Foundry's own". New actors of that kind get it on their prototype token; the GM drawer's Set vision
 * writes it onto actors and their tokens that already exist.
 * Verified: common/documents/token.mjs — sight.range NumberField(min 0, nullable), sight.angle AngleField (0–360).
 */
export const VISION_VERSION = 1;
export const VISION_KINDS = Object.freeze(["player", "summon", "npc", "boss", "mob"]);
export const VISION_LIMITS = Object.freeze({ range: [0, 10000], angle: [1, 360] });

export const defaultVision = () => ({ schemaVersion: VISION_VERSION, kinds: {} });

/** A number inside the field's limits, or null (blank, wrong or out of range). */
export function visionValue(field, raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Number(raw);
  const [min, max] = VISION_LIMITS[field] ?? [0, 0];
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

export function normalizeVision(raw) {
  const value = defaultVision();
  const errors = [];
  if (!isPlainObject(raw) || raw.schemaVersion !== VISION_VERSION) return { value, errors: raw === undefined || raw === null ? [] : ["visionDefaults: unknown version"] };
  for (const k of VISION_KINDS) {
    const e = raw.kinds?.[k];
    if (!isPlainObject(e)) continue;
    const range = visionValue("range", e.range);
    const angle = visionValue("angle", e.angle);
    if (range !== null || angle !== null) value.kinds[k] = { range, angle };
  }
  return { value, errors };
}

/** One field of one kind changed in the settings window; blank clears it. → the new setting value. */
export function visionEdit(current, kind, field, raw) {
  const v = normalizeVision(current).value;
  if (!VISION_KINDS.includes(kind) || !(field in VISION_LIMITS)) return v;
  const e = { range: null, angle: null, ...v.kinds[kind], [field]: visionValue(field, raw) };
  if (e.range === null && e.angle === null) delete v.kinds[kind];
  else v.kinds[kind] = e;
  return v;
}

/** The vision kind of an actor: a character is a player; an NPC is its Buxa kind (npc, boss, mob, summon). */
export function visionKindOf(type, npcKind) {
  if (type === "character") return "player";
  if (type !== "npc") return null;
  return VISION_KINDS.includes(npcKind) ? npcKind : "npc";
}

/** Sight changes for a { range, angle } pair, only the parts that are set. → { range?, angle? } or null */
export function sightPatch(entry) {
  if (!entry) return null;
  const out = {};
  if (Number.isFinite(entry.range)) out.range = entry.range;
  // Foundry's own rule for a new token: vision is on when it has a range.
  if (entry.range > 0) out.enabled = true;
  if (Number.isFinite(entry.angle)) out.angle = entry.angle;
  return Object.keys(out).length ? out : null;
}
