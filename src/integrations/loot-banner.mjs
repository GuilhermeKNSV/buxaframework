import { RARITIES } from "../core/rarity.mjs";

/**
 * The name banner of an item on the ground (owner-approved design m5/LootBanner, board 18: pick B, Rare 1, Relic 2).
 * Each rarity carries onto its banner the identity it has on the item sheet (items R59): junk scratches, common
 * plain lines, uncommon growth glow, rare cut crystal, epic double frame, legendary comet, mythical pearl lines and
 * stars, relic sealed reliquary, masterwork riveted plate with embers, secret smoke and flicker, divine rays from
 * above, special energy flowing both ways with a heartbeat. Looks live in styles/features/loot-banner.css.
 * The decoration is fixed markup (no user text); the name is set by the caller with textContent.
 */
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
export const bannerRarity = (rarity) => (RARITIES.includes(rarity) ? rarity : "common");

/** Inner markup of a banner: decoration plus an empty <b> for the name. */
export function bannerMarkup(rarity) {
  const r = bannerRarity(rarity);
  return `<span class="bxf-ban bxf-ban--${r}">${DECOR[r]}<b></b></span>`;
}

/** Fill a tag element (the pickup button) with the banner of a ground record. */
export function fillBanner(tag, { rarity, name, quantity }) {
  const r = bannerRarity(rarity);
  tag.style.setProperty("--c", `var(--bxf-rarity-${r === "secret" ? "secret-edge" : r})`);
  tag.style.setProperty("--n", `var(--bxf-rarity-${r}-name)`);
  tag.innerHTML = bannerMarkup(r);
  tag.querySelector("b").textContent = quantity > 1 ? `${name} ×${quantity}` : name;
  return tag;
}
