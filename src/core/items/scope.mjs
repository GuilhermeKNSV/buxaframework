/**
 * "Only for" dice groups (2026-12-12, after board 119 A). Pure.
 * Attached effects on use, stack rows and DNA given on use can name the dice groups they belong to:
 * entry.groups = [groupId] (absent or empty: every use of the item). A use rolls one group; only the entries
 * for it (or for every use) run.
 */
const ID = /^[A-Za-z0-9_-]{1,40}$/;

/** Does an entry run when this group is used? groupId null: a use with no dice group. */
export const forGroup = (entry, groupId) => !Array.isArray(entry?.groups) || !entry.groups.length || (groupId != null && entry.groups.includes(groupId));

/** Checks entry.groups. err(path, message) */
export function scopeErrors(entry, path, err) {
  if (entry?.groups === undefined) return;
  if (!Array.isArray(entry.groups) || entry.groups.length > 12 || entry.groups.some((x) => typeof x !== "string" || !ID.test(x))) err(`${path}.groups`, "dice groups of this item");
}

const useTime = (g) => g?.mode === "evolve" || g?.mode === "take" || g?.lasts === "permanent" || g?.lasts === "turns";

/** The rules as one use of this group sees them: on-use effects, stack rows and on-use DNA of other groups left out. */
export function scopeToGroup(rules, groupId) {
  if (!rules) return rules;
  const out = { ...rules };
  if (Array.isArray(rules.attached)) out.attached = rules.attached.filter((a) => a.when !== "use" || forGroup(a, groupId));
  if (Array.isArray(rules.stacks)) out.stacks = rules.stacks.filter((r) => forGroup(r, groupId));
  if (Array.isArray(rules.dnaGrants)) out.dnaGrants = rules.dnaGrants.filter((g) => !useTime(g) || forGroup(g, groupId));
  return out;
}

/** After a group is deleted: links to it are taken out everywhere (an entry left with none runs on every use). */
export function unscopeGroup(rules, groupId) {
  const strip = (e) => (Array.isArray(e?.groups) && e.groups.includes(groupId) ? { ...e, groups: e.groups.filter((x) => x !== groupId) } : e);
  const out = { ...rules };
  for (const k of ["attached", "stacks", "dnaGrants"]) if (Array.isArray(rules[k])) out[k] = rules[k].map(strip);
  return out;
}
