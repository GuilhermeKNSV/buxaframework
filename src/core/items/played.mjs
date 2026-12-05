/**
 * The item as it plays. Pure. Everything that plays an item (bonuses, use, effects, stacks, skills, sheet) reads it
 * through here. Owner 2026-12-05: quest lines no longer add a reward (the GM changes the item by hand), so this is
 * the item's own rules.
 */
import { readItemRules } from "./rules.mjs";

/** flags: the module's flag object on the item (flags.buxaframework) → played rules or null. */
export const readPlayedRules = (flags) => readItemRules(flags?.item);
/** The same from an item document or its data. */
export const playedRulesOf = (item, moduleId = "buxaframework") => readPlayedRules((item?._source?.flags ?? item?.flags)?.[moduleId]);
