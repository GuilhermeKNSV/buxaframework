import { cleanRarity, isAnimated, rarityColorVar, rarityRank } from "../core/rarity.mjs";

/**
 * The name banner of an item on the ground (board 129, owner 2026-12-23; first design m5/LootBanner): a plate made of the
 * rarity's own material, the same one its sheet and its tile have. The outline of each plate is in
 * styles/features/loot-banner.css. Fixed markup (no user text); the name is set by the caller with textContent.
 */
/** The first plates (design m5/LootBanner), for the solid rarities. */
const LINES = '<i class="l t"></i><i class="l b"></i>';
const DECOR = Object.freeze({
  junk: '<i class="l b"></i>',
  common: LINES,
  uncommon: '<i class="grow"></i><i class="l b"></i>',
  rare: '<i class="edge"></i><i class="face"></i><i class="facet a"></i><i class="facet z"></i>',
  epic: `${LINES}<i class="l t2"></i><i class="l b2"></i>`,
  legendary: `${LINES}<i class="comet t"></i><i class="comet b"></i>`,
  mythical: `${LINES}<i class="star s1"></i><i class="star s2"></i><i class="star s3"></i><i class="star s4"></i>`,
  relic: '<i class="seal a"></i><i class="seal z"></i><i class="dia a"></i><i class="dia z"></i>',
  masterwork: '<i class="rv r1"></i><i class="rv r2"></i><i class="rv r3"></i><i class="rv r4"></i><i class="em e1"></i><i class="em e2"></i><i class="em e3"></i>',
  secret: '<i class="smoke"></i>',
  divine: `<i class="rays"></i>${LINES}`,
  special: `${LINES}<i class="l t2"></i><i class="l b2"></i>`
});

/** A known rarity, or "common" for anything else (never an unknown class name). */
export const bannerRarity = (rarity) => cleanRarity(rarity, "common");

/** Inner markup of a banner: the plate plus an empty <b> for the name. The upper half of the ladder keeps moving. */
export function bannerMarkup(rarity) {
  const r = bannerRarity(rarity);
  if (!isAnimated(r)) return `<span class="bxf-sban bxf-sban--${r}">${DECOR[r]}<b></b></span>`;
  const live = rarityRank(r) >= rarityRank("epic") ? " live" : "";
  return `<span class="bxf-ban bxf-ban--${r}"><bxf-material mode="strip" r="${r}"${live}></bxf-material><b></b></span>`;
}

/** Fill a tag element (the pickup button) with the banner of a ground record. */
export function fillBanner(tag, { rarity, name, quantity }) {
  const r = bannerRarity(rarity);
  tag.style.setProperty("--c", rarityColorVar(r));
  tag.style.setProperty("--n", `var(--bxf-rarity-${r}-name)`);
  tag.innerHTML = bannerMarkup(r);
  tag.querySelector("b").textContent = quantity > 1 ? `${name} ×${quantity}` : name;
  return tag;
}
