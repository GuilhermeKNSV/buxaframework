import { fillEmptyDice } from "../core/dice/fill-empty.mjs";

let told = false;
/** The world's roller for Buxa rolls: Foundry's Roll, with empty dice filled. */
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
