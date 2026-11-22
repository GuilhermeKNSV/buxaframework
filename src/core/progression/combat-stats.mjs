/**
 * Damage reduction and initiative (spec progression R34, R50, R68). Pure.
 */
import { applyIncreases } from "../items/increases.mjs";

/** Effective damage reduction: stored base (owner edits it) plus item bonuses; never negative. */
export function damageReductionOf(base, bonus = []) {
  const b = Number.isFinite(base) ? Math.max(0, Math.trunc(base)) : 0;
  return Math.max(0, Math.floor(applyIncreases(b, bonus).value));
}

/**
 * The damage one hit really does (board 68 spec): first the attacker's "damage dealt %" and the target's "damage taken %"
 * (each -100..+1000, added to 100%), then flat damage reduction. Rounded down; never below 0. Healing is never changed.
 */
export function damageAfter({ amount, dealtPct = 0, takenPct = 0, dr = 0 }) {
  if (!(amount > 0)) return amount;
  const pct = (p) => Math.min(1000, Math.max(-100, Number.isFinite(p) ? p : 0));
  const scaled = Math.floor(amount * Math.max(0, 100 + pct(dealtPct) + pct(takenPct)) / 100 + 1e-9);
  return Math.max(0, scaled - Math.max(0, dr || 0));
}

/**
 * Rewrite the pending dnd5e HP updates so `dr` is taken off one damage application (flat, per hit). A negative `dr`
 * adds damage (a "damage taken +%" made the hit bigger).
 * Healing (amount <= 0) and zero DR are left untouched. Temp HP absorbs first, as in dnd5e.
 * @returns {object|null} the new updates, or null when nothing changes
 */
export function reduceDamageUpdates({ amount, dr, hp, updates }) {
  if (!(amount > 0) || !dr || !Number.isFinite(dr)) return null;
  const temp = hp.temp ?? 0;
  const reduced = Math.max(0, amount - dr);
  const deltaTemp = Math.min(temp, reduced);
  const rest = reduced - deltaTemp;
  // dnd5e raises updates.temp to temp HP granted in the same application; that grant stays.
  const granted = Number(updates?.["system.attributes.hp.temp"]);
  const wasLeft = temp - Math.min(temp, amount);
  const left = Number.isFinite(granted) && granted > wasLeft ? Math.max(temp - deltaTemp, granted) : temp - deltaTemp;
  return {
    ...updates,
    "system.attributes.hp.temp": left,
    "system.attributes.hp.value": Math.max(0, hp.value - rest)
  };
}
