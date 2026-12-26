import { ANIMATED_RARITIES, RARITIES } from "../../core/rarity.mjs";

/**
 * The rarities for a drop-down: the 12, and the animated ones for the group under them.
 * now: the value in use; value(id): what an option stores.
 */
export function rarityLists(L, now, value = (id) => id) {
  const row = (id) => ({ value: value(id), label: L(`BUXA.Rarity.${id}`), selected: value(id) === now });
  return { rarities: RARITIES.map(row), animated: ANIMATED_RARITIES.map(row) };
}
