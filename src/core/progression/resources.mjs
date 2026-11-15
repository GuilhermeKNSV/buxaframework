/**
 * Resource math (spec progression R33, R45-R46, R56-R59). Pure.
 * A resource has a stored base max and current; effective max adds item bonuses.
 */
import { applyIncreases } from "../items/increases.mjs";

/** dnd5e paths for linked resources; Buxa-only resources live in the actor flag. */
export const LINK_PATHS = Object.freeze({
  hp: { value: "system.attributes.hp.value", max: "system.attributes.hp.max" },
  primary: { value: "system.resources.primary.value", max: "system.resources.primary.max", label: "system.resources.primary.label" },
  secondary: { value: "system.resources.secondary.value", max: "system.resources.secondary.max", label: "system.resources.secondary.label" },
  tertiary: { value: "system.resources.tertiary.value", max: "system.resources.tertiary.max", label: "system.resources.tertiary.label" }
});

export function resourceState(res, stored, bonus = []) {
  const baseMax = Number.isFinite(stored?.max) ? stored.max : res.startMax;
  const max = Math.max(0, applyIncreases(baseMax, bonus).value);
  const raw = Number.isFinite(stored?.value) ? stored.value : baseMax;
  const value = Math.min(max, Math.max(0, raw));
  return { id: res.id, label: res.label, color: res.color, baseMax, max, value, clamped: value !== raw, pct: max > 0 ? value / max : 0 };
}

/** A typed effective max becomes a base max net of item bonuses; null when no exact base exists. */
export function baseMaxFor(typedMax, bonus = []) {
  const { flat, multiplier } = applyIncreases(0, bonus);
  if (multiplier === 0) return null;
  const base = typedMax / multiplier - flat;
  return Math.round(base * 1e8) / 1e8;
}

/**
 * Writes a typed current or max produces (R59). Same value = no change.
 * @returns {{ max?: number, value?: number } | null}
 */
export function editResource(res, stored, bonus, { field, value }) {
  if (!Number.isFinite(value)) return null;
  const st = resourceState(res, stored, bonus);
  if (field === "value") {
    const v = Math.min(st.max, Math.max(0, value));
    return v === st.value ? null : { value: v };
  }
  if (value < 0) return null;
  const base = baseMaxFor(value, bonus);
  if (base === null || base === st.baseMax) return null;
  const out = { max: base };
  if (res.refillOnMax) out.value = Math.max(0, applyIncreases(base, bonus).value);
  return out;
}

const crossed = (from, to, every) => Math.floor(to / every) - Math.floor(from / every);

/**
 * Base max and current changes for a level change (R46): max first, then restore (only going up).
 * Going down reverses the max growth; current is clamped to the effective max (base plus item bonuses), so the
 * part of current that bonuses pay for is kept and a full restore fills it too.
 */
export function levelResourceChange(res, stored, from, to, bonus = []) {
  const l = res.levelUp;
  const st = resourceState(res, stored, bonus);
  const gain = l.maxGain * crossed(from, to, l.maxEvery);
  const baseMax = Math.max(0, st.baseMax + gain);
  const max = Math.max(0, applyIncreases(baseMax, bonus).value);
  let value = Math.min(st.value, max);
  if (to > from && l.restore !== "none" && crossed(from, to, l.restoreEvery) > 0) {
    if (l.restore === "full") value = max;
    else if (l.restore === "flat") value = Math.min(max, value + l.restoreAmount);
    else if (l.restore === "percent") value = Math.min(max, value + Math.ceil((max * l.restoreAmount) / 100));
  }
  if (baseMax === st.baseMax && value === st.value) return null;
  return { max: baseMax, value, maxDelta: baseMax - st.baseMax };
}
