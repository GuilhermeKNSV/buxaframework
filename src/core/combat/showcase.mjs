import { isPlainObject } from "../deep.mjs";

/**
 * Boss showcase on a combatant (owner 2026-11-14). Pure. Combatant flag `showcase` =
 * { schemaVersion, on, shown, again, look }.
 * on: the GM chose to show it (combat pane right-click); shown: it already played on the boss's first turn;
 * again: play it again whenever the boss changes to another look during the combat; look: the look it last played for.
 */
export const SHOWCASE_VERSION = 1;

export function readShowcase(flag) {
  if (!isPlainObject(flag) || flag.schemaVersion !== SHOWCASE_VERSION) return { on: false, shown: false, again: false, look: null };
  return { on: flag.on === true, shown: flag.shown === true, again: flag.again === true, look: typeof flag.look === "string" ? flag.look : null };
}

export function withShowcase(flag, patch) {
  const cur = readShowcase(flag);
  const pick = (k) => (patch[k] !== undefined ? patch[k] : cur[k]);
  return { schemaVersion: SHOWCASE_VERSION, on: pick("on"), shown: pick("shown"), again: pick("again"), look: pick("look") };
}

/** Plays now? Only when it is on, has not played yet, and this client has not played it already. */
export const shouldPlay = (flag, playedHere) => { const s = readShowcase(flag); return s.on && !s.shown && !playedHere; };

/** Plays again after a change of look? On, already shown, "again" chosen, and the worn look is a different one. */
export function shouldPlayAgain(flag, worn, playedHere) {
  const s = readShowcase(flag);
  return s.on && s.shown && s.again && Boolean(worn) && worn !== s.look && !playedHere;
}
