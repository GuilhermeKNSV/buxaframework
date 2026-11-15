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
 * Rewrite the pending dnd5e HP updates so `dr` is taken off one damage application (flat, per hit).
 * Healing (amount <= 0) and zero DR are left untouched. Temp HP absorbs first, as in dnd5e.
 * @returns {object|null} the new updates, or null when nothing changes
 */
export function reduceDamageUpdates({ amount, dr, hp, updates }) {
  if (!(amount > 0) || !(dr > 0)) return null;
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
