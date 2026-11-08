/**
 * Linking players to a character (spec sheets R47). Pure.
 * Linked non-GM users become Owner; every other non-GM user and the default become None;
 * GMs are never changed. Nobody linked = only GMs can open the character.
 */
export const LEVELS = Object.freeze({ NONE: 0, OWNER: 3 });

export function linkedOwnership(users, linkedIds, current = {}) {
  const linked = new Set(linkedIds);
  const next = { ...current, default: LEVELS.NONE };
  const summary = { owners: [], removed: [] };
  for (const u of users) {
    if (u.isGM) continue;
    const level = linked.has(u.id) ? LEVELS.OWNER : LEVELS.NONE;
    if ((current[u.id] ?? current.default ?? 0) !== level) (level === LEVELS.OWNER ? summary.owners : summary.removed).push(u.name);
    next[u.id] = level;
  }
  return { ownership: next, summary };
}
