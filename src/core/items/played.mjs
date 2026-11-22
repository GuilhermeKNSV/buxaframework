/**
 * The item as it plays (board 70): its own rules plus the rewards of its unlocked evolutions. Pure.
 * Everything that plays an item (bonuses, use, effects, stacks, skills, sheet) reads it through here; the editors
 * keep reading the item's own rules, so a reward is never saved into them.
 */
import { readItemRules } from "./rules.mjs";
import { readProgress, applyEvolutions } from "./evolutions.mjs";

/** flags: the module's flag object on the item (flags.buxaframework) → played rules or null. */
export const readPlayedRules = (flags) => applyEvolutions(readItemRules(flags?.item), readProgress(flags?.evolution));
/** The same from an item document or its data. */
export const playedRulesOf = (item, moduleId = "buxaframework") => readPlayedRules((item?._source?.flags ?? item?.flags)?.[moduleId]);
