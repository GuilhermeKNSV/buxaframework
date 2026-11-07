/**
 * The 12 rarities, fixed in code (ADR 0002). Order = rank (index 0 lowest).
 * Colors live in the design tokens (`--bxf-rarity-<id>`); this list is the single ranking source.
 */
export const RARITIES = Object.freeze([
  "junk", "common", "uncommon", "rare", "epic", "legendary",
  "mythical", "relic", "masterwork", "secret", "divine", "special"
]);

const DEFAULT_RARITY = RARITIES[0];

/** Unknown ids fall back to the lowest tier; `known` tells the caller to report it. */
export function resolveRarity(id) {
  const known = RARITIES.includes(id);
  return { id: known ? id : DEFAULT_RARITY, rank: known ? RARITIES.indexOf(id) : 0, known };
}

/** CSS value for the rarity's outline/name color. `secret` is near-black, so it shows its edge color. */
export function rarityColorVar(id) {
  const { id: resolved } = resolveRarity(id);
  return resolved === "secret" ? "var(--bxf-rarity-secret-edge)" : `var(--bxf-rarity-${resolved})`;
}

export const compareRarity = (a, b) => resolveRarity(a).rank - resolveRarity(b).rank;
