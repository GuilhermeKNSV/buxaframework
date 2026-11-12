/**
 * NPC mode and GM overrides (M7; spec sheets R16, R22–R28; owner boards 29 A and 30). Pure.
 *
 * Actor flag `npc` = { schemaVersion, mode: "quick" | "visual", overrides: { [attrId]: { value?, modifier?, dice? } } }
 * - Mode is a presentation of one sheet; a missing or unknown mode reads as the world default (I6: Quick).
 * - An override replaces the computed result for that field (owner answer 12): item bonuses, rebirth caps and
 *   other computed parts no longer apply to it. It never changes invested points, pools, equipment or inventory.
 */
import { isPlainObject } from "../deep.mjs";

export const NPC_VERSION = 1;
export const NPC_MODES = Object.freeze(["quick", "visual"]);
export const OVERRIDE_FIELDS = Object.freeze(["value", "modifier", "dice"]);
export const OVERRIDE_LIMITS = Object.freeze({ value: [0, 999999], modifier: [-99999, 99999], dice: [1, 100] });

const okNumber = (field, v) => Number.isInteger(v) && v >= OVERRIDE_LIMITS[field][0] && v <= OVERRIDE_LIMITS[field][1];

/** Read the flag; anything malformed is dropped, never misread (ADR 0001). */
export function readNpc(flag, defaultMode = "quick") {
  const fallback = NPC_MODES.includes(defaultMode) ? defaultMode : "quick";
  if (!isPlainObject(flag) || flag.schemaVersion !== NPC_VERSION) return { mode: fallback, overrides: {} };
  const overrides = {};
  for (const [id, o] of Object.entries(isPlainObject(flag.overrides) ? flag.overrides : {})) {
    if (!isPlainObject(o)) continue;
    const clean = {};
    for (const f of OVERRIDE_FIELDS) if (okNumber(f, o[f])) clean[f] = o[f];
    if (Object.keys(clean).length) overrides[id] = clean;
  }
  return { mode: NPC_MODES.includes(flag.mode) ? flag.mode : fallback, overrides };
}

/**
 * Validate one attribute's override form (R24). Inputs are strings as typed: blank clears that field, zero is valid,
 * any invalid field rejects the whole save naming the field. → { ok, value: { value?, modifier?, dice? } } | { ok: false, field }
 */
export function parseOverride(input) {
  const out = {};
  for (const f of OVERRIDE_FIELDS) {
    const raw = String(input?.[f] ?? "").trim().replace("−", "-");
    if (raw === "") continue;
    if (!/^[+-]?\d+$/.test(raw)) return { ok: false, field: f };
    const n = Number(raw);
    if (!okNumber(f, n)) return { ok: false, field: f };
    out[f] = n;
  }
  return { ok: true, value: out };
}

/** The next flag with one attribute's overrides set (empty = cleared). */
export function withOverride(flag, attrId, fields, defaultMode = "quick") {
  const cur = readNpc(flag, defaultMode);
  const overrides = { ...cur.overrides };
  if (fields && Object.keys(fields).length) overrides[attrId] = { ...fields };
  else delete overrides[attrId];
  return { schemaVersion: NPC_VERSION, mode: cur.mode, overrides };
}

export function withMode(flag, mode, defaultMode = "quick") {
  const cur = readNpc(flag, defaultMode);
  return { schemaVersion: NPC_VERSION, mode: NPC_MODES.includes(mode) ? mode : cur.mode, overrides: cur.overrides };
}

/**
 * Apply an override to an attribute state (stats.attributeState). The value override replaces the value and, unless
 * the modifier is overridden too, the modifier is worked out again from it with the attribute's own rule.
 * → state with `overridden: { value, modifier, dice }` (booleans).
 */
export function applyOverride(st, ov, attr) {
  if (!ov) return { ...st, overridden: null };
  const out = { ...st, overridden: { value: ov.value !== undefined, modifier: ov.modifier !== undefined, dice: ov.dice !== undefined } };
  if (ov.value !== undefined) {
    out.value = ov.value;
    if (ov.modifier === undefined && attr?.modifier?.enabled) out.modifier = Math.floor(ov.value / attr.modifier.every);
  }
  if (ov.modifier !== undefined) out.modifier = ov.modifier;
  if (ov.dice !== undefined) out.dice = ov.dice;
  return out;
}
