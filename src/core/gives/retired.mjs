/*
 * Retired give targets (owner 2026-12-05: "ditch armor class, keep only damage reduction, migrate anything that is
 * armor class to DR"). Armor class is no longer offered anywhere; what still says AC (old data, compendium items,
 * a world not migrated yet) counts and reads as damage reduction. Pure.
 */
export const RETIRED_STATS = Object.freeze({ ac: "damageReduction" });

const retiredKey = (t) => (t && typeof t === "object" && (t.kind === "stat" || t.kind === "other") && Object.hasOwn(RETIRED_STATS, t.key) ? RETIRED_STATS[t.key] : null);

/** The target as it counts today (same object when nothing is retired). */
export function liveTarget(t) {
  const k = retiredKey(t);
  return k ? { ...t, key: k } : t;
}

/**
 * Every retired target anywhere inside a stored value, replaced (copy on write: untouched parts keep their identity).
 * → { value, changed: number of targets replaced }
 */
export function retireTargets(value) {
  let changed = 0;
  const walk = (v) => {
    if (Array.isArray(v)) {
      let out = null;
      v.forEach((x, i) => { const y = walk(x); if (y !== x) (out ??= v.slice())[i] = y; });
      return out ?? v;
    }
    if (!v || typeof v !== "object") return v;
    let out = null;
    const k = retiredKey(v);
    if (k) { out = { ...v, key: k }; changed += 1; }
    for (const [key, x] of Object.entries(v)) { const y = walk(x); if (y !== x) (out ??= { ...v })[key] = y; }
    return out ?? v;
  };
  const next = walk(value);
  return { value: next, changed };
}
