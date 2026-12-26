import { isPlainObject } from "../deep.mjs";

/**
 * When an item, skill or form can be used (owner 2026-12-22). Pure. Every part is optional; absent = no limit.
 *
 * rules.limits = {
 *   cooldown: 0..99,            ready again after this many turns (a form: counted from when it ends). It counts rounds
 *                               of the fight it was used in, so nothing has to tick and it is gone when the fight ends
 *   level: bool,                the item's level requirement (rules.requirement.level) also counts for using it
 *   combat: "any" | "in" | "out",
 *   needs: { resource, cmp: "below" | "above", pct: 1..100 } | null      only while that resource is below / at least pct %
 * }
 * Actor flag (flags.buxaframework.cooldowns): { schemaVersion, items: { [key]: { fight: combat id, ready: round } } }
 *   key: an item id, or an effect template's id (effects that can't land again for some turns, effects/extras).
 */
export const LIMITS_VERSION = 1;
export const COMBAT_USE = Object.freeze(["any", "in", "out"]);
export const NEED_CMP = Object.freeze(["below", "above"]);
export const COOLDOWN_MAX = 99;
export const LIMIT_KINDS = Object.freeze(["item", "magic", "form"]);
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

export const defaultLimits = () => ({ cooldown: 0, level: false, combat: "any", needs: null });
export const limitsOf = (rules) => ({ ...defaultLimits(), ...(isPlainObject(rules?.limits) ? rules.limits : {}) });

/** Checks rules.limits. err(field, message) */
export function validateLimits(rules, err) {
  const l = rules.limits;
  if (l === undefined || l === null) return;
  if (!isPlainObject(l)) return err("limits", "when it can be used");
  if (l.cooldown !== undefined && !isInt(l.cooldown, 0, COOLDOWN_MAX)) err("limits.cooldown", `0 to ${COOLDOWN_MAX} turns`);
  if (l.level !== undefined && typeof l.level !== "boolean") err("limits.level", "on or off");
  if (l.combat !== undefined && !COMBAT_USE.includes(l.combat)) err("limits.combat", "any time, in combat or out of combat");
  if (l.needs != null) {
    if (!isPlainObject(l.needs) || typeof l.needs.resource !== "string" || !l.needs.resource) err("limits.needs.resource", "pick a resource");
    else {
      if (!NEED_CMP.includes(l.needs.cmp)) err("limits.needs.cmp", "below or above");
      if (!isInt(l.needs.pct, 1, 100)) err("limits.needs.pct", "1 to 100 %");
    }
  }
}

/** How many limits are set (the Configure list shows the page as used). */
export function limitCount(rules) {
  const l = limitsOf(rules);
  return [l.cooldown > 0, l.level && rules?.requirement?.level > 0, l.combat !== "any", Boolean(l.needs)].filter(Boolean).length;
}

/**
 * Why it can't be used now. now: { fighting, level (null: no level, an NPC), resource(id) → { value, max, label } | null,
 * wait: turns left } → { reason, ...what the message names } | null
 */
export function limitBlock(rules, now) {
  const l = limitsOf(rules);
  if (now.wait > 0) return { reason: now.wait === 1 ? "cooldown-one" : "cooldown", n: now.wait };
  if (l.combat === "in" && !now.fighting) return { reason: "only-in-combat" };
  if (l.combat === "out" && now.fighting) return { reason: "only-out-of-combat" };
  const need = rules?.requirement?.level ?? 0;
  if (l.level && need > 0 && Number.isFinite(now.level) && now.level < need) return { reason: "level", n: need };
  if (l.needs) {
    const r = now.resource(l.needs.resource);
    // A character without that resource can't meet either side.
    const pct = r?.max > 0 ? (r.value / r.max) * 100 : null;
    const ok = pct !== null && (l.needs.cmp === "below" ? pct < l.needs.pct : pct >= l.needs.pct);
    if (!ok) return { reason: `needs-${l.needs.cmp}`, n: l.needs.pct, name: r?.label ?? l.needs.resource };
  }
  return null;
}

/** The actor flag, read safely. */
export function readCooldowns(flag) {
  const items = {};
  if (isPlainObject(flag) && flag.schemaVersion === LIMITS_VERSION && isPlainObject(flag.items)) {
    for (const [k, v] of Object.entries(flag.items)) if (isPlainObject(v) && typeof v.fight === "string" && Number.isInteger(v.ready)) items[k] = { fight: v.fight, ready: v.ready };
  }
  return { schemaVersion: LIMITS_VERSION, items };
}

/** Turns left for this key. fight: { id, round } | null (not fighting: always ready). */
export function waitOf(state, key, fight) {
  const c = state.items[key];
  return c && fight && c.fight === fight.id ? Math.max(0, c.ready - fight.round) : 0;
}

/** Starts a wait of n turns; waits of other fights and finished ones are dropped. */
export function startWait(state, key, n, fight) {
  const items = Object.fromEntries(Object.entries(state.items).filter(([k]) => waitOf(state, k, fight) > 0));
  if (fight && n > 0) items[key] = { fight: fight.id, ready: fight.round + n };
  return { schemaVersion: LIMITS_VERSION, items };
}
