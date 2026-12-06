/**
 * Derived attribute and proficiency state (spec progression R18-R31, R64-R67). Pure.
 * `bonus` arguments are lists of active item increases for the target (items/increases.mjs).
 */
import { applyIncreases } from "../items/increases.mjs";
import { investedIn, claimsOf } from "./ledger.mjs";
import { tierStyle } from "./config.mjs";

/** Number display modes (R35); float noise is cleaned first. */
export function displayNumber(v, mode = "truncate") {
  if (!Number.isFinite(v)) return 0;
  const clean = Math.round(v * 1e8) / 1e8;
  if (mode === "full") return clean;
  if (mode === "ceil") return Math.ceil(clean);
  if (mode === "floor") return Math.floor(clean);
  return Math.trunc(clean);
}

/** Largest whole x >= 0 with applyIncreases(base + x) <= limit; Infinity when bonuses zero it out. */
export function roomUnder(base, bonus, limit) {
  const { flat, multiplier } = applyIncreases(0, bonus);
  if (multiplier === 0) return Infinity;
  let x = Math.floor(limit / multiplier - flat - base + 1e-9);
  while (x >= 0 && applyIncreases(base + x, bonus).value > limit + 1e-9) x -= 1;
  return Math.max(0, x);
}

/** Can claim k (1-based) stand? Borrowed claims need effective progress; backed ones need invested OR effective. */
function claimSupported(claim, k, cap, invested, effective) {
  const need = k * cap;
  if (claim.borrowed?.length) return effective >= need;
  return invested >= need || effective >= need;
}

/** `modBonus`: increases that target the modifier itself (items R29, effects R9); they go on top of the cap. */
export function attributeState(cfg, attr, ledger, bonus = [], modBonus = []) {
  const invested = investedIn(ledger, "attribute", attr.id);
  const applied = applyIncreases(invested, bonus);
  const effective = applied.value;
  const r = attr.rebirth;
  const claims = r.enabled ? claimsOf(ledger, attr.id) : [];
  const claimed = claims.length;
  let value, base, room, ready = false, cycle = null;
  if (r.enabled) {
    const cap = r.maxPoints;
    value = Math.min(cap, Math.max(0, effective - claimed * cap));
    base = Math.min(cap, Math.max(0, invested - claimed * cap));
    ready = effective >= (claimed + 1) * cap;
    room = ready ? 0 : roomUnder(invested, bonus, (claimed + 1) * cap);
    cycle = { progress: value, cap };
  } else {
    value = effective;
    base = invested;
    room = attr.maxValue > 0 ? roomUnder(invested, bonus, attr.maxValue) : Infinity;
  }
  let modifier = attr.modifier.enabled ? Math.floor(displayNumber(value, cfg.general.numberDisplay) / attr.modifier.every) : 0;
  const modCap = r.enabled && r.lockModifier ? r.baseCap + claimed * r.capPer : null;
  if (modCap !== null) modifier = Math.min(modifier, modCap);
  const modApplied = applyIncreases(modifier, modBonus);
  const modifierBase = modifier;
  if (modBonus.length) modifier = Math.trunc(Math.round(modApplied.value * 1e8) / 1e8);
  const unsupported = [];
  claims.forEach((c, i) => { if (!claimSupported(c, i + 1, r.maxPoints, invested, effective)) unsupported.push(i + 1); });
  // The highest backed claim sets the floor: a backed claim k needs k × cap invested, even after a borrowed one.
  const backed = claims.reduce((top, c, i) => (!c.borrowed?.length && invested >= (i + 1) * r.maxPoints ? i + 1 : top), 0);
  return {
    id: attr.id, label: attr.label, tag: attr.tag, ability: attr.ability,
    invested, effective, value: displayNumber(value, cfg.general.numberDisplay), base, bonus: { flat: applied.flat, percent: applied.percent },
    modifier, modifierBase, modCap, dice: r.enabled ? 1 + Math.floor(claimed / r.dieEvery) : 1,
    claimed, tier: tierStyle(cfg, claimed), ready, cycle, room,
    refundFloor: r.enabled ? backed * r.maxPoints : 0,
    unsupported,
    projection: Math.max(0, Math.round(base))
  };
}

/** Points that a rebirth claimed now would borrow from bonuses (R26, R27). */
export function borrowedForClaim(state, cap) {
  return Math.max(0, (state.claimed + 1) * cap - state.invested);
}

export function proficiencyState(cfg, entry, ledger, attrStates, bonus = [], modBonus = 0) {
  const invested = investedIn(ledger, "proficiency", entry.id);
  const value = applyIncreases(invested, bonus).value;
  const linked = entry.attributeId ? attrStates[entry.attributeId] ?? null : null;
  const own = cfg.proficiencies.mode === "attribute" ? Math.trunc(Math.max(0, value) / entry.modEvery) : Math.trunc(value);
  const base = entry.features.modifier ? own : 0;
  const modifier = base + (cfg.proficiencies.mode === "attribute" && linked ? linked.modifier : 0) + modBonus;
  return {
    id: entry.id, label: entry.label, invested, value: displayNumber(value, cfg.general.numberDisplay),
    own: base, linked: linked ? { id: linked.id, label: linked.label, modifier: linked.modifier } : null,
    modifier, features: entry.features
  };
}

/** Roll menu formulas (R66): N × 1d20 + M. Advantage adds a die and keeps best; disadvantage keeps worst. */
export function rollOptions(dice, modifier, { proficiency = false } = {}) {
  const base = proficiency ? 1 : dice;
  return {
    normal: { count: base, keep: base > 1 ? "best" : null, modifier },
    advantage: { count: proficiency ? 2 : base + 1, keep: "best", modifier },
    disadvantage: { count: proficiency ? 2 : Math.max(base, 2), keep: "worst", modifier }
  };
}

export function rollFormula({ count, keep, modifier }) {
  const pool = count > 1 ? `${count}d20${keep === "worst" ? "kl" : "kh"}` : "1d20";
  if (!modifier) return pool;
  return `${pool} ${modifier < 0 ? "-" : "+"} ${Math.abs(modifier)}`;
}
