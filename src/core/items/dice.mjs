/**
 * Dice math (spec items R11–R16). Pure.
 * stats: { attributes: { [key]: { value, mod } }, proficiencies: { [key]: { mod } } } or null for
 * an ownerless world item. Attribute-derived parts that cannot be resolved stay `null` and the
 * view shows a placeholder instead of guessing.
 */
export function resolveDice(entry, stats) {
  const count = entry.mode === "fixed" ? entry.count : attrValue(stats, entry.countFrom);
  const modifier = modifierValue(entry.modifier, stats);
  const bonus = entry.bonus;
  const flat = modifier === null ? null : modifier + bonus;
  const known = count !== null && flat !== null;
  return {
    count,
    faces: entry.faces,
    modifier,
    bonus,
    flat,
    known,
    min: known ? count + flat : null,
    max: known ? count * entry.faces + flat : null,
    formula: formatFormula(count, entry.faces, flat)
  };
}

function attrValue(stats, key) {
  const v = stats?.attributes?.[key]?.value;
  return Number.isInteger(v) && v >= 0 ? Math.min(v, 100) : null;
}

function modifierValue(modifier, stats) {
  if (!modifier || modifier.kind === "none") return 0;
  const source = modifier.kind === "attribute" ? stats?.attributes : stats?.proficiencies;
  const v = source?.[modifier.key]?.mod;
  return Number.isInteger(v) ? v : null;
}

function formatFormula(count, faces, flat) {
  const dice = `${count ?? "?"}d${faces}`;
  if (flat === null) return `${dice} + ?`;
  if (flat === 0) return dice;
  return `${dice} ${flat > 0 ? "+" : "−"} ${Math.abs(flat)}`;
}
