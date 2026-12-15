/**
 * Owner 2026-12-14: tokens marked dead always lie under the living ones (five corpses in a corridor hid the players).
 * Pure. tokens: [{ id, sort, dead }] of one scene → [{ _id, sort }] for the dead ones that are not already under every
 * living token. The order among the dead is kept. Elevation still wins over sort (a flying token stays above).
 */
export function deadUnderUpdates(tokens) {
  const living = tokens.filter((t) => !t.dead);
  const dead = tokens.filter((t) => t.dead).sort((a, b) => a.sort - b.sort);
  if (!living.length || !dead.length) return [];
  const floor = Math.min(...living.map((t) => t.sort));
  if (dead.every((t) => t.sort < floor)) return [];
  return dead.map((t, i) => ({ _id: t.id, sort: floor - dead.length + i })).filter((u, i) => u.sort !== dead[i].sort);
}
