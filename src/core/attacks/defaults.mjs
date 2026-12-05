import { isPlainObject } from "../deep.mjs";

/**
 * Combat defaults (combat dice rework, docs/spec/combat-dice.md; owner 2026-12-05). Pure.
 * One world setting "combatDefaults" holds the house rules; every attack's test may say "default" or override one.
 * mode "basic" keeps Dice and Usage exactly as before; "combat" shows the Combat tab. Switching never deletes data.
 */
export const COMBAT_DEFAULTS_VERSION = 1;
export const COMBAT_MODES = Object.freeze(["basic", "combat"]);
/** Choices per rule (the first is the built-in default). Tests may also store "default". */
export const RULE_CHOICES = Object.freeze({
  crit: ["max", "double", "note"],          // natural max on the test: max damage, double the dice, a note only
  fumble: ["note", "miss"],                 // natural min: a note only, or an automatic miss
  tie: ["attacker", "defender", "reroll", "gm"],
  dodged: ["none", "half"],                 // damage when the defender wins: nothing, or half
  rangeBasis: ["natural", "total"],         // result ranges read the die face or the total
  autoRoll: ["off", "on"],                  // roll the next die by itself after a win
  playerDefense: ["player", "auto"],        // a player's counter-test: they click (GM can roll it), or rolls right away
  npcDefense: ["click", "auto"]             // an NPC's counter-test: the GM clicks, or it rolls right away
});
export const RULES = Object.freeze(Object.keys(RULE_CHOICES));
export const LINGER_MAX = 600;

export function defaultCombatDefaults() {
  const out = { schemaVersion: COMBAT_DEFAULTS_VERSION, mode: "basic", diceOverTokens: true, linger: 30 };
  for (const k of RULES) out[k] = RULE_CHOICES[k][0];
  return out;
}

/** The setting, read safely: unknown versions give the defaults; each bad field falls back on its own. */
export function readCombatDefaults(raw) {
  const out = defaultCombatDefaults();
  if (!isPlainObject(raw) || raw.schemaVersion !== COMBAT_DEFAULTS_VERSION) return out;
  if (COMBAT_MODES.includes(raw.mode)) out.mode = raw.mode;
  for (const k of RULES) if (RULE_CHOICES[k].includes(raw[k])) out[k] = raw[k];
  if (typeof raw.diceOverTokens === "boolean") out.diceOverTokens = raw.diceOverTokens;
  // Seconds a die stays over the token; 0 = until the token's turn ends.
  if (Number.isInteger(raw.linger) && raw.linger >= 0 && raw.linger <= LINGER_MAX) out.linger = raw.linger;
  return out;
}

export const isCombatMode = (defaults) => defaults?.mode === "combat";

/** One rule for one test: its own override, or the world default. defaults: as readCombatDefaults returns it. */
export function ruleOf(test, key, defaults) {
  const own = test?.[key];
  if (own !== undefined && own !== "default" && RULE_CHOICES[key]?.includes(own)) return own;
  const world = defaults?.[key];
  return RULE_CHOICES[key]?.includes(world) ? world : RULE_CHOICES[key]?.[0];
}
