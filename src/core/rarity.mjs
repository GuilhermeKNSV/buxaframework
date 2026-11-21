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

/**
 * The rarity a folder name stands for ("Legendary", "legendary", " Epic "), or null.
 * labels: { [rarity id]: shown name } (the localized names), so "Lendário" matches too in another language.
 */
export function rarityOfName(name, labels = {}) {
  const n = String(name ?? "").trim().toLowerCase();
  if (!n) return null;
  return RARITIES.find((r) => r === n || String(labels[r] ?? "").trim().toLowerCase() === n) ?? null;
}

/**
 * The rarity colours as hex, for drawing on a canvas (which cannot read CSS variables cheaply). Must match
 * `--bxf-rarity-<id>` in styles/tokens.css (a test holds them equal); `secret` uses its edge colour.
 */
export const RARITY_HEX = Object.freeze({
  junk: "#59616d", common: "#9098a6", uncommon: "#55c86a", rare: "#4d98f0", epic: "#9a68e8", legendary: "#f2ca43",
  mythical: "#ffca43", relic: "#f060b8", masterwork: "#df4e56", secret: "#b8c0d0", divine: "#78ddff", special: "#ff202c"
});

export const compareRarity = (a, b) => resolveRarity(a).rank - resolveRarity(b).rank;
