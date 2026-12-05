/**
 * The HP a combat view shows (owner 2026-12-05: the pane said 0/20 while the sheet said otherwise). Buxa's HP resource
 * (the one linked to dnd5e HP) is what the sheet shows, so read it; dnd5e's own HP only when Buxa cannot read the actor.
 * → { id, value, max } | null
 */
export function shownHp(actor, progression) {
  if (!actor) return null;
  try {
    const st = progression?.state(actor);
    const def = st?.cfg?.resources?.find((r) => r.link === "hp");
    const r = def ? st.resources.find((x) => x.id === def.id) : null;
    if (r) return { id: r.id, value: r.value, max: r.max };
  } catch { /* an actor Buxa cannot read falls back to dnd5e */ }
  const hp = actor.system?.attributes?.hp;
  return hp && typeof hp.value === "number" ? { id: null, value: hp.value, max: Number(hp.max) || 0 } : null;
}
