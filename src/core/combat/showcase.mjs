import { isPlainObject } from "../deep.mjs";

/**
 * Boss showcase on a combatant (owner 2026-11-14). Pure. Combatant flag `showcase` = { schemaVersion, on, shown }.
 * on: the GM chose to show it (combat pane right-click); shown: it already played on the boss's first turn.
 */
export const SHOWCASE_VERSION = 1;

export function readShowcase(flag) {
  if (!isPlainObject(flag) || flag.schemaVersion !== SHOWCASE_VERSION) return { on: false, shown: false };
  return { on: flag.on === true, shown: flag.shown === true };
}

export function withShowcase(flag, patch) {
  const cur = readShowcase(flag);
  return { schemaVersion: SHOWCASE_VERSION, on: patch.on ?? cur.on, shown: patch.shown ?? cur.shown };
}

/** Plays now? Only when it is on, has not played yet, and this client has not played it already. */
export const shouldPlay = (flag, playedHere) => { const s = readShowcase(flag); return s.on && !s.shown && !playedHere; };
