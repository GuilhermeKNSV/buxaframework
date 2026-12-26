import { fillEmptyDice } from "../core/dice/fill-empty.mjs";

let told = false;
/** The world's roller for Buxa rolls: Foundry's Roll, with empty dice filled. */
/** A roll with a flat number added after it was rolled (a lowest or highest total), shown as a part of it. */
export const makeAdjust = (env) => (rolled, n) => {
  const { Roll, terms } = env.foundry.dice;
  const sign = new terms.OperatorTerm({ operator: n < 0 ? "-" : "+" });
  const part = new terms.NumericTerm({ number: Math.abs(n) });
  sign._evaluated = part._evaluated = true;
  return Roll.fromTerms([...rolled.terms, sign, part], rolled.options);
};

export function makeRollDice(env) {
  return async (formula) => fillEmptyDice(await new env.foundry.dice.Roll(formula).evaluate(), {
    warn: (n) => {
      if (told) return;
      told = true;
      let method = "?";
      try { method = JSON.stringify(env.game.settings.get("core", "diceConfiguration")); } catch { /* no setting */ }
      console.warn(`Buxa | ${n} die result(s) came back without a number and were rolled digitally. Dice Configuration: ${method}`);
    }
  });
}
