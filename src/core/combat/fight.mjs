/** The started fight an actor is in. combats: Foundry's combats → { id, round } | null. Pure (reads only what it is given). */
export function fightOf(combats, actor) {
  const c = [...(combats ?? [])].find((x) => x.started && [...x.combatants].some((m) => m.actor?.uuid === actor?.uuid));
  return c ? { id: c.id, round: c.round ?? 0 } : null;
}
