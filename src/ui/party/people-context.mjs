/**
 * What the Party Sheet's People tab shows (board 64). Pure.
 * input: { p (party), sub (subtab id | null = the main tab), isGM, players: [actor], actorOf(uuid) → actor | null,
 *          itemOf(uuid) → { uuid, name, img, color } | null, picker: { open, query, actors: [actor] } | null, L, F }
 * actor = { uuid, name, img, canOpen }
 * → { subs, sub, kind, groups: [group], rows: [row], picker, isGM, canAddGroup, canAddSub }
 */
export function peopleView({ p, sub = null, isGM, players, actorOf, itemOf, picker = null, L }) {
  const visible = (x) => isGM || !x.hidden;
  const subtabs = p.subtabs.filter(visible);
  const current = sub ? subtabs.find((s) => s.id === sub) ?? null : null;
  const faces = (list) => list.map(actorOf).filter(Boolean);
  const group = (g, fixed = false) => ({
    id: g.id, name: g.name, color: g.color, size: g.size, hidden: g.hidden, fixed,
    faces: fixed ? g.faces : faces(g.actors), count: fixed ? g.faces.length : g.actors.length
  });
  const kind = current?.kind ?? "normal";
  const groups = kind === "advanced" ? [] : current
    ? current.groups.filter(visible).map((g) => group(g))
    : [group({ id: "players", name: L("BUXA.PartyPeople.Players"), color: p.color, size: "md", hidden: false, faces: players }, true), ...p.groups.filter(visible).map((g) => group(g))];
  const rows = kind !== "advanced" ? [] : current.rows.map((r) => {
    const a = actorOf(r.actor);
    return a ? { ...a, slots: r.slots.map(itemOf).filter(Boolean) } : null;
  }).filter(Boolean);
  return {
    isGM, sub: current?.id ?? null, kind,
    subs: [{ id: "", name: L("BUXA.PartyPeople.All"), on: !current }, ...subtabs.map((s) => ({ id: s.id, name: s.name, on: s.id === current?.id, kind: s.kind, kindLabel: L(`BUXA.PartyPeople.Kind.${s.kind}`), hidden: s.hidden }))],
    groups, rows, empty: kind === "advanced" ? !rows.length : !groups.some((g) => g.faces.length) && !groups.length,
    picker: isGM && picker?.open ? { query: picker.query, actors: picker.actors } : null,
    rowsSay: kind === "advanced" ? L(isGM ? "BUXA.PartyPeople.RowsSayGm" : "BUXA.PartyPeople.RowsSay") : "",
    canAddGroup: isGM && kind !== "advanced", canAddSub: isGM,
    current: current ? { id: current.id, name: current.name, kind: current.kind, hidden: current.hidden } : null
  };
}
