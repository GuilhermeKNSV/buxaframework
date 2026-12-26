import { BORDERS, GRAND_BORDERS, isPictureBorder } from "../../core/tokens/stamp.mjs";
import { ANIMATED_RARITIES, isAnimated, RARITIES, rarityColorVar } from "../../core/rarity.mjs";

/** The first of the ornate rings in BORDERS: the plain ones come before it, the grand ones (and "none") after. */
const ORNATE_FROM = BORDERS.indexOf("runes");
const SETS = Object.freeze({
  plain: ["none", ...BORDERS.slice(0, ORNATE_FROM).filter((id) => !isPictureBorder(id))],
  metal: BORDERS.filter(isPictureBorder),
  ornate: BORDERS.slice(ORNATE_FROM).filter((id) => id !== "none" && !GRAND_BORDERS.includes(id)),
  grand: [...GRAND_BORDERS]
});

/**
 * What the token stamper and Buxa settings → Tokens offer for a ring: the borders in four families, and the rarities.
 * look: a stamp or a token group. animated: which rarities are shown, when the person chose it.
 */
export function ringChoices(look, L, animated = null) {
  const animatedOn = animated ?? isAnimated(look.rarity);
  return {
    borderSets: Object.entries(SETS).map(([set, ids]) => ({ id: set, label: L(`BUXA.Ts.Set.${set}`), last: set === "grand", borders: ids.map((id) => ({ id, label: L(`BUXA.Ts.Border.${id}`), on: look.border === id })) })),
    animatedOn, rarities: (animatedOn ? ANIMATED_RARITIES : RARITIES).map((id) => ({ id, label: L(`BUXA.Rarity.${id}`), color: rarityColorVar(id), on: look.rarity === id })),
    canMove: isAnimated(look.rarity)
  };
}

/** Scrolls the list of rings (only the list) to the one in use. */
export function showChosenRing(root) {
  const list = root?.querySelector(".bxf-ts__rings");
  const on = list?.querySelector(".bxf-ts__tile.is-on");
  if (on) list.scrollTop = Math.max(0, on.getBoundingClientRect().top - list.getBoundingClientRect().top - (list.clientHeight - on.offsetHeight) / 2);
}
