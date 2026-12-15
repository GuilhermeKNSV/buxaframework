/**
 * Owner 2026-12-13 ("1d20 null = 0"): a roll came back with a die that had no number (saved as null) and no total.
 * Foundry asks the client's Dice Configuration how to fulfil each die; when that gives no number, Buxa rolls that die
 * digitally instead of posting an empty result, and says so once in the console with the configured method.
 * Verified V14: DiceTerm#results [{ result, active }], DiceTerm#randomFace(), Roll#_evaluateTotal(), Roll#_total
 * (client/dice/roll.mjs:446, client/dice/terms/dice.mjs:375).
 */
export function fillEmptyDice(roll, { warn = () => {} } = {}) {
  let fixed = 0;
  for (const term of roll?.dice ?? []) {
    for (const r of term.results ?? []) {
      if (Number.isFinite(r.result)) continue;
      r.result = term.randomFace();
      fixed++;
    }
  }
  if (!fixed) return roll;
  roll._total = roll._evaluateTotal();
  warn(fixed);
  return roll;
}
