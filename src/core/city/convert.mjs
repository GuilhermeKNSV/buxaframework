import { lockedRules, missingIn } from "./needs.mjs";

/** Is this thing (an item's own { keys, name, type }) the one a rule or a bill talks about? */
export function isThing(item, thing) {
  if (!item || thing?.kind !== "item") return false;
  const id = thing.uuid.split(".").pop();
  return (item.keys ?? []).some((k) => k === thing.uuid || k.endsWith(`.${id}`)) || (item.name === thing.name && (!thing.type || item.type === thing.type));
}

/**
 * What a deposited item becomes (owner: "cooked bear meat = 5 Rations"). → null (nothing says anything about it) |
 * { rule, to, used, left, out } | { rule, missing: [need], locked: [kind id] } (it is stored as it is)
 */
export function conversionFor(city, item, qty, ctx) {
  const locks = lockedRules(city);
  let blocked = null;
  for (const rule of city.rules) {
    if (rule.off || !rule.to) continue;
    const row = rule.from.find((f) => isThing(item, f.thing));
    // Already what it would become: nothing to do, or it would turn round and round.
    if (!row || isThing(item, rule.to)) continue;
    const missing = missingIn(city, rule.needs, ctx);
    const locked = locks.get(rule.id) ?? [];
    if (missing.length || locked.length) { blocked ??= { rule, missing, locked }; continue; }
    const times = Math.floor(qty / row.n);
    return { rule, to: rule.to, used: times * row.n, left: qty - times * row.n, out: times * row.gives, row };
  }
  return blocked;
}
