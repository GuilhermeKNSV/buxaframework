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
    key: e.key, label: e.label, icon: e.icon, color: e.color, hex: /^#[0-9a-fA-F]{6}$/.test(e.color) ? e.color : "#e6e9f0", own: e.own, ownText: L(e.own ? "BUXA.Gives.Icons.Own" : "BUXA.Gives.Icons.Builtin")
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

/**
 * Owner 2026-11-27: the colour of one thing (names on item cards, "+ DEX", skill tree text). Attributes and
 * proficiencies keep theirs as `accent`, resources as `color` (progression settings); combat stats in giveIcons.colors.
 * → { prog, icons } (only the one that changed is new)
 */
export function withColor({ prog, icons }, key, hex) {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return { prog, icons };
  const [kind, id] = key.split(":");
  const set = (list, field) => list.map((x) => (x.id === id ? { ...x, [field]: hex } : x));
  if (kind === "attribute") return { prog: { ...prog, attributes: set(prog.attributes, "accent") }, icons };
  if (kind === "resource") return { prog: { ...prog, resources: set(prog.resources, "color") }, icons };
  if (kind === "proficiency") return { prog: { ...prog, proficiencies: { ...prog.proficiencies, entries: set(prog.proficiencies.entries, "accent") } }, icons };
  if (kind === "stat") return { prog, icons: { ...icons, schemaVersion: 1, stats: { ...(icons?.stats ?? {}) }, colors: { ...(icons?.colors ?? {}), [id]: hex } } };
  return { prog, icons };
}
