/**
 * The 12 rarities, fixed in code (ADR 0002, amended 2026-12-24). Order = rank (index 0 lowest). The default everywhere.
 * Colors live in the design tokens (`--bxf-rarity-<id>`); this file is the single ranking source.
 */
export const RARITIES = Object.freeze([
  "junk", "common", "uncommon", "rare", "epic", "legendary", "mythical", "relic", "masterwork", "secret", "divine", "special"
]);

/**
 * The animated rarities, each made of its own living material (src/ui/rarity). Behind "Animated" wherever a rarity is picked
 * (owner 2026-12-24: plain ones first, these under names of their own). Order = rank, on one ladder with the 12.
 */
export const ANIMATED_RARITIES = Object.freeze([
  "rusted", "polished", "verdant", "superior", "crystalline", "arcane", "exotic", "gilded", "royal", "ancient", "opaline",
  "hallowed", "molten", "cursed", "spectral", "veiled", "chaotic", "void", "astral", "celestial", "bloodbound", "eternal"
]);
export const ALL_RARITIES = Object.freeze([...RARITIES, ...ANIMATED_RARITIES]);

/** The animated rarity that stands on the same step as each of the 12. */
const TWIN = Object.freeze({
  junk: "rusted", common: "polished", uncommon: "verdant", rare: "crystalline", epic: "arcane", legendary: "gilded",
  mythical: "opaline", relic: "hallowed", masterwork: "molten", secret: "veiled", divine: "celestial", special: "bloodbound"
});
const PLAIN = Object.freeze(Object.fromEntries(Object.entries(TWIN).map(([plain, animated]) => [animated, plain])));

export const isAnimated = (id) => ANIMATED_RARITIES.includes(id);
/** For one day (2026-12-23) the 12 were stored as "solid-<id>". */
const unsolid = (id) => (typeof id === "string" && id.startsWith("solid-") ? id.slice(6) : id);
/** The id as it is called now, or the fallback when it is no rarity. */
export const cleanRarity = (id, fallback = null) => (ALL_RARITIES.includes(unsolid(id)) ? unsolid(id) : fallback);
/** Buxa rules that still say "solid-epic" → the same rules saying "epic"; anything else comes back as it is. */
export const renameRarity = (v) => (typeof v?.rarity === "string" && v.rarity !== unsolid(v.rarity) ? { ...v, rarity: unsolid(v.rarity) } : v);
export const isRarity = (id) => cleanRarity(id) !== null;
/** The one of the 12 on the same step ("gilded" → "legendary"); a rarity with none ("astral") is its own. */
export const baseRarity = (id) => PLAIN[id] ?? unsolid(id);
/** Rank on the ladder, -1 when unknown. */
export const rarityRank = (id) => ANIMATED_RARITIES.indexOf(TWIN[unsolid(id)] ?? id);

const DEFAULT_RARITY = RARITIES[0];

/** Unknown ids fall back to the lowest tier; `known` tells the caller to report it. */
export function resolveRarity(id) {
  const known = isRarity(id);
  return { id: cleanRarity(id, DEFAULT_RARITY), rank: known ? rarityRank(id) : 0, known };
}

/** CSS value for the rarity's outline/name color. `secret` and `veiled` are near-black, so they show their edge color. */
export function rarityColorVar(id) {
  const { id: resolved } = resolveRarity(id);
  return `var(--bxf-rarity-${resolved}${baseRarity(resolved) === "secret" ? "-edge" : ""})`;
}

/**
 * The rarity a folder name stands for ("Legendary", "legendary", " Epic "), or null.
 * labels: { [rarity id]: shown name } (the localized names), so "Lendário" matches too in another language.
 */
export function rarityOfName(name, labels = {}) {
  const n = String(name ?? "").trim().toLowerCase();
  if (!n) return null;
  return ALL_RARITIES.find((r) => r === n || String(labels[r] ?? "").trim().toLowerCase() === n) ?? null;
}

/**
 * The rarity colours as hex, for drawing on a canvas (which cannot read CSS variables cheaply). Must match
 * `--bxf-rarity-<id>` in styles/tokens.css (a test holds them equal); `secret` and `veiled` use their edge colour.
 */
export const RARITY_HEX = Object.freeze({
  rusted: "#8d6a4f", polished: "#9aa4b4", verdant: "#55c86a", superior: "#2fc9b6", crystalline: "#4d98f0", arcane: "#a06cf2",
  exotic: "#ff8a78", gilded: "#ffc02e", royal: "#cf3f66", ancient: "#c98d4e", opaline: "#d8c9ff", hallowed: "#f060b8",
  molten: "#ff7a3c", cursed: "#a8d62a", spectral: "#9ff5d8", veiled: "#b8c0d0", chaotic: "#ff4fd2", void: "#eceaf6",
  astral: "#6d78ff", celestial: "#8fe3ff", bloodbound: "#ff2a36", eternal: "#edc46e",
  junk: "#59616d", common: "#9098a6", uncommon: "#55c86b", rare: "#4d98f1", epic: "#9a68e8",
  legendary: "#f2ca43", mythical: "#ffca43", relic: "#f060b9", masterwork: "#df4e56",
  secret: "#b8c0d1", divine: "#78ddff", special: "#ff202c"
});
