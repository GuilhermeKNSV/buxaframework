/**
 * Rules of a skill tree's groups (board 134). Pure. All of them are off at 0:
 *   max: at most N of the group's nodes can be learned · capAt: its free node (capstone) comes after N learned
 *   (0: all of them) · openLevel: closed below this character level · openSpent: closed until N points are spent in the
 *   rest of the tree. A closed or full group only stops NEW nodes: learned ones stay, and their ranks can still grow.
 */
export const GROUP_RULES = Object.freeze({ max: 99, capAt: 99, openLevel: 1000, openSpent: 9999 });

export const readGroupRules = (g) => Object.fromEntries(Object.entries(GROUP_RULES).map(([k, top]) => [k, Number.isInteger(g?.[k]) && g[k] > 0 && g[k] <= top ? g[k] : 0]));

const inside = (g, n) => n.x >= g.x && n.x <= g.x + g.w && n.y >= g.y && n.y <= g.y + g.h;
const membersOf = (tree, g) => Object.values(tree.nodes).filter((n) => n.id !== g.capstone && inside(g, n)).map((n) => n.id);

const maps = new WeakMap();
/** The ruled groups of a tree with their nodes (built once per tree object). → { of: Map(nodeId → [entry]), list: [{ group, ids }] } */
export function ruledGroups(tree) {
  let m = maps.get(tree);
  if (m) return m;
  const list = (tree.groups ?? []).filter((g) => g.max || g.openLevel || g.openSpent).map((group) => ({ group, ids: membersOf(tree, group) }));
  const of = new Map();
  for (const e of list) for (const id of [...e.ids, ...(e.group.capstone ? [e.group.capstone] : [])]) of.set(id, [...(of.get(id) ?? []), e]);
  m = { of, list };
  maps.set(tree, m);
  return m;
}

const learnedIn = (prog, ids) => ids.filter((id) => (prog.ranks[id] ?? 0) > 0).length;

/**
 * Why a new node of a ruled group cannot be learned now, or null.
 * spentOutside(group) → points spent in the tree outside that group. → { reason, group, n } | null
 */
export function groupBlock(tree, prog, id, { level = 0, spentOutside = () => 0 } = {}) {
  for (const { group, ids } of ruledGroups(tree).of.get(id) ?? []) {
    if (group.openLevel && level < group.openLevel) return { reason: "group-level", group, n: group.openLevel };
    if (group.openSpent && spentOutside(group) < group.openSpent) return { reason: "group-spent", group, n: group.openSpent };
    if (group.max && group.capstone !== id && learnedIn(prog, ids) >= group.max) return { reason: "group-max", group, n: group.max };
  }
  return null;
}

/** How many nodes of a group its free node asks for: capAt, never more than the group has or lets anyone learn. */
export const capstoneNeed = (group, count) => Math.min(group.capAt || count, group.max || count, count);
