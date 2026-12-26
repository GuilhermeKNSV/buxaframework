/**
 * What the Economy window shows (rework 2026-12-16): the currencies as blocks in list order — one chain per exchange
 * group (at its first member's place) and one block per currency with no group. In a chain each card after the first
 * links to the one before ("1 Gold = 50 Silver", `per` on the later one) and shows its worth in the group's base.
 * up / down: the `by` of economyEdit "move" that swaps a card with its neighbour in the same block kind (0 = none).
 * Pure; worth values follow groupOf (a `per` under 2 counts as 2).
 */
export function economyView(econ) {
  const list = econ?.currencies ?? [];
  const at = (c) => list.indexOf(c);
  const alone = list.filter((c) => !c.group);
  const seen = new Set();
  const blocks = [];
  for (const c of list) {
    if (!c.group) { blocks.push({ group: "", members: [c] }); continue; }
    if (seen.has(c.group)) continue;
    seen.add(c.group);
    blocks.push({ group: c.group, members: list.filter((x) => x.group === c.group) });
  }
  return blocks.map(({ group, members }) => {
    const values = members.reduce((acc, x, i) => [...acc, i === 0 ? 1 : acc[i - 1] * Math.max(2, x.per)], []);
    const kin = group ? members : alone;
    return {
      group, base: group ? members[0] : null, count: members.length,
      cards: members.map((c, i) => {
        const k = kin.indexOf(c);
        return {
          currency: c, isBase: Boolean(group) && i === 0 && members.length > 1, prev: group && i > 0 ? members[i - 1] : null,
          worth: group && i > 0 ? values[i] : null,
          up: k > 0 ? at(kin[k - 1]) - at(c) : 0, down: k >= 0 && k < kin.length - 1 ? at(kin[k + 1]) - at(c) : 0
        };
      })
    };
  });
}
