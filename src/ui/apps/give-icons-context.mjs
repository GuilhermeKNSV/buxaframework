/**
 * The Icons page (board 65 C): one picture per thing an item can give, grouped on the left. Pure.
 * cat: the give catalog (core/gives/catalog) · group: the open group id · L(key) → text
 * → { groups: [{ id, label, count, on }], group: { id, label, count }, tiles: [{ key, label, icon, color, own, ownText }] }
 * Attributes appear once (score and modifier share a picture).
 */
export function giveIconsView(cat, group, L) {
  const open = cat.groups.find((g) => g.id === group) ?? cat.groups[0] ?? null;
  const once = (g) => {
    const seen = new Set();
    return g.entries.filter((e) => (seen.has(e.key) ? false : seen.add(e.key)));
  };
  const tiles = open ? once(open).map((e) => ({
    key: e.key, label: e.label, icon: e.icon, color: e.color, own: e.own, ownText: L(e.own ? "BUXA.Gives.Icons.Own" : "BUXA.Gives.Icons.Builtin")
  })) : [];
  return {
    groups: cat.groups.map((g) => ({ id: g.id, label: g.label, count: once(g).length, on: g.id === open?.id })),
    group: open ? { id: open.id, label: open.label, count: tiles.length, anyOwn: tiles.some((t) => t.own) } : null,
    tiles
  };
}

/**
 * The world data after choosing a picture for one key ("attribute:str", "stat:ac", …); path "" = back to built-in.
 * prog: the progression config · icons: the giveIcons setting. → { prog, icons } (only the one that changed is new)
 */
export function withIcon({ prog, icons }, key, path) {
  const [kind, id] = key.split(":");
  const set = (list) => list.map((x) => (x.id === id ? { ...x, icon: { ...(x.icon ?? { enabled: false }), path } } : x));
  if (kind === "attribute") return { prog: { ...prog, attributes: set(prog.attributes) }, icons };
  if (kind === "resource") return { prog: { ...prog, resources: set(prog.resources) }, icons };
  if (kind === "proficiency") return { prog: { ...prog, proficiencies: { ...prog.proficiencies, entries: set(prog.proficiencies.entries) } }, icons };
  if (kind === "stat") {
    const stats = { ...(icons?.stats ?? {}) };
    if (path) stats[id] = path; else delete stats[id];
    return { prog, icons: { ...icons, schemaVersion: 1, stats } };
  }
  return { prog, icons };
}
