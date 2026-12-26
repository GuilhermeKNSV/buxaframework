import { seenAs } from "./display.mjs";
import { discoveryNow } from "./special.mjs";

/**
 * The effects running on a unit, over its token (owner 2026-12-24): only those that run out, each with the turns it
 * has left. Sizes are pixels on the screen, the same at every zoom. Pure.
 */
export const ICON = Object.freeze({ size: 24, gap: 6, row: 4, most: 8, badge: 13 });

/**
 * Turns to show. An effect that hits at the start of its unit's turn but counts down at the end has used this turn up
 * once it hit: 4 becomes 3 with the hit, not a turn's length later. onTurn: it is this unit's turn now, and the effect
 * was already there when the turn began.
 */
export function turnsShown(instance, onTurn) {
  const e = instance.effect;
  const spent = onTurn && e.countAt === "end" && e.turnRule === "own" && e.triggers?.start?.on === true;
  return Math.max(0, instance.remaining - (spent ? 1 : 0));
}

/** Turns to show once this point of the turn has passed (own: the unit's own turn). */
export function turnsAfter(instance, phase, own) {
  const e = instance.effect;
  if (!Number.isInteger(instance.remaining) || instance.via === "equipped") return null;
  if (e.countAt === phase && (own || e.turnRule === "every")) return Math.max(0, instance.remaining - 1);
  return turnsShown(instance, own && phase === "start");
}

/** rows: [{ id, instance, at }] (at: when it landed, ms) → [{ id, img, nature, turns, explains }], what this viewer may see. */
export function tokenEffects(rows, { isGM, onTurn = false, since = 0 }) {
  const out = [];
  for (const { id, instance, at = 0 } of rows) {
    if (!instance || !Number.isInteger(instance.remaining) || instance.via === "equipped") continue;
    const face = faceOnToken(instance, isGM);
    if (face) out.push({ id, ...face, turns: turnsShown(instance, onTurn && at <= since), explains: instance.effect.mapTip !== false });
  }
  return out;
}

/** Its picture and side for this viewer: null = not theirs to know · a hidden one has no picture. */
export function faceOnToken(instance, isGM) {
  const seen = seenAs(discoveryNow(instance), isGM === true);
  if (seen === "none") return null;
  return { img: seen === "hidden" ? "" : instance.img, nature: seen !== "full" ? "unknown" : instance.effect.nature === "harmful" ? "harm" : "help" };
}

/** Where the i-th of n icons sits: its middle, from the bottom middle of the rows (y up is negative). */
export function cellAt(i, n) {
  const step = ICON.size + ICON.gap;
  const row = Math.floor(i / ICON.row);
  const inRow = Math.min(ICON.row, n - row * ICON.row);
  return { x: ((i % ICON.row) - (inRow - 1) / 2) * step, y: -(row * step + ICON.size / 2) };
}
export const rowsHigh = (n) => (n ? Math.ceil(n / ICON.row) * (ICON.size + ICON.gap) : 0);
