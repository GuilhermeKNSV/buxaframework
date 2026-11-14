import { isPlainObject } from "../deep.mjs";

/**
 * Boss showcase on a combatant (owner 2026-11-14). Pure. Combatant flag `showcase` =
 * { schemaVersion, on, shown, again, look, only }.
 * on: the GM chose to show it (combat pane right-click); shown: it already played on the boss's first turn;
 * again: play it again whenever the boss changes to another look during the combat; look: the look it last played for;
 * only: a look id — then it plays only when the boss changes to that look (not on its first turn), once.
 */
export const SHOWCASE_VERSION = 1;

export function readShowcase(flag) {
  if (!isPlainObject(flag) || flag.schemaVersion !== SHOWCASE_VERSION) return { on: false, shown: false, again: false, look: null, only: null };
  const id = (v) => (typeof v === "string" && v ? v : null);
  return { on: flag.on === true, shown: flag.shown === true, again: flag.again === true, look: id(flag.look), only: id(flag.only) };
}

export function withShowcase(flag, patch) {
  const cur = readShowcase(flag);
  const pick = (k) => (patch[k] !== undefined ? patch[k] : cur[k]);
  return { schemaVersion: SHOWCASE_VERSION, on: pick("on"), shown: pick("shown"), again: pick("again"), look: pick("look"), only: pick("only") };
}

/** Plays on the first turn? On, not tied to one look, not played yet, and not already played on this client. */
export const shouldPlay = (flag, playedHere) => { const s = readShowcase(flag); return s.on && !s.only && !s.shown && !playedHere; };

/**
 * Plays after a change of look? The worn look must be a different one than it last played for. Tied to one look:
 * only when that look is put on. Otherwise: once shown, and "again" chosen.
 */
export function shouldPlayAgain(flag, worn, playedHere) {
  const s = readShowcase(flag);
  if (!s.on || !worn || worn === s.look || playedHere) return false;
  return s.only ? worn === s.only : s.shown && s.again;
}
