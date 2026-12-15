import { groupsOf } from "../../core/items/groups.mjs";

/**
 * "Only for" dice groups (2026-12-12): one line of chips on an attached effect, a stack row or a DNA row.
 * "Every use" is on when no group is picked; picking groups limits the row to them. Shown only when the item has
 * two or more dice groups. Partial "bxf-group-scope"; clicks wired by wireGroupConfig (data-gscope).
 */
export function scopeView(draft, entry, path, L) {
  const groups = groupsOf(draft);
  if (groups.length < 2) return null;
  const on = new Set(entry?.groups ?? []);
  return { path, all: !on.size, label: L("BUXA.Scope.Label"), allLabel: L("BUXA.Scope.All"),
    chips: groups.map((g) => ({ id: g.id, name: g.name || L("BUXA.Grp.Untitled"), on: on.has(g.id) })) };
}

/** Toggles one group of the entry at path ("stacks.2"); id "" = every use again. → new draft | null (no such entry) */
export function scopeEdit(draft, path, id) {
  const [list, at] = path.split(".");
  const i = Number(at);
  const rows = draft?.[list];
  if (!Array.isArray(rows) || !rows[i]) return null;
  const cur = rows[i].groups ?? [];
  const groups = !id ? [] : cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
  const { groups: _g, ...rest } = rows[i];
  const next = groups.length ? { ...rest, groups } : rest;
  return { ...draft, [list]: rows.map((r, j) => (j === i ? next : r)) };
}
