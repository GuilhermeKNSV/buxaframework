/**
 * Dice math (spec items R11–R16). Pure.
 * stats: { attributes: { [key]: { value, mod } }, proficiencies: { [key]: { mod } } } or null for
 * an ownerless world item. Attribute-derived parts that cannot be resolved stay `null` and the
 * view shows a placeholder instead of guessing.
 */
export function resolveDice(entry, stats, { modifierName = null } = {}) {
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
    formula: formatFormula(count, entry.faces, flat, modifier === null ? { name: modifierName, bonus } : null),
    // Board 80: the dice without the modifier nobody can resolve yet (no owner); the card adds it as a small chip.
    base: modifier === null ? formatFormula(count, entry.faces, bonus, null) : null,
    // The range of those dice alone (no owner yet), so the card still says 1–6 next to the +DEX chip.
    baseMin: modifier === null && count !== null ? count + bonus : null,
    baseMax: modifier === null && count !== null ? count * entry.faces + bonus : null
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

/**
 * Tidy dice text (items R92): "NdF + B", one sign and spaces, never "+ 0"; a missing count shows "?dF";
 * a modifier that cannot be resolved is added by name; 0 dice show the flat number alone.
 */
function formatFormula(count, faces, flat, unresolved) {
  const signed = (n) => `${n > 0 ? "+" : "−"} ${Math.abs(n)}`;
  const dice = count === 0 ? "" : `${count ?? "?"}d${faces}`;
  if (unresolved) {
    const parts = [dice, `+ ${unresolved.name || "?"}`, unresolved.bonus ? signed(unresolved.bonus) : ""].filter(Boolean);
    return dice ? parts.join(" ") : parts.join(" ").replace(/^\+ /, "");
  }
  if (!dice) return String(flat < 0 ? `−${Math.abs(flat)}` : flat);
  if (flat === 0) return dice;
  return `${dice} ${signed(flat)}`;
}
