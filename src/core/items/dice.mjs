import { parseFormula, evaluate, describe } from "../formula/formula.mjs";
/**
 * Dice math (spec items R11–R16). Pure.
 * stats: { attributes: { [key]: { value, mod } }, proficiencies: { [key]: { mod } } } or null for
 * an ownerless world item. Attribute-derived parts that cannot be resolved stay `null` and the
 * view shows a placeholder instead of guessing.
 */
/**
 * Owner 2026-12-13: "being able to put anything as the modifier for the dice". A row's `adds` is one formula
 * (STR, CHA mod, a proficiency, +2, {a:str.mod} + {p:swords} + 2…) that replaces Modifier, Also add and Bonus. Rows
 * without it keep those three as before; addsOf() writes them as that formula for the editor.
 */
export const hasAdds = (entry) => typeof entry?.adds === "string";
export function addsOf(entry) {
  if (hasAdds(entry)) return entry.adds;
  const ref = (m) => (m?.kind === "attribute" && m.key ? `{a:${m.key}.mod}` : m?.kind === "proficiency" && m.key ? `{p:${m.key}}` : "");
  const parts = [ref(entry?.modifier), ref(entry?.also)].filter(Boolean);
  const b = Number.isInteger(entry?.bonus) ? entry.bonus : 0;
  let out = parts.join(" + ");
  if (b) out = out ? `${out} ${b < 0 ? "-" : "+"} ${Math.abs(b)}` : String(b);
  return out;
}
const bonusOf = (entry) => (hasAdds(entry) ? 0 : entry.bonus ?? 0);
/** What a row's own formula adds, with its steps ("STR 3 + Swords 2"); value null when nobody owns it yet. */
export function addsRun(entry, stats) {
  if (!hasAdds(entry) || !entry.adds.trim()) return { value: 0, steps: "" };
  // Plain numbers need nobody: "2" adds 2 even before anyone owns the item.
  const scope = stats?.formula ?? (entry.adds.includes("{") ? null : { resolve: () => 0, nameOf: () => "" });
  const run = scope ? runFormulaOf(entry.adds, scope) : null;
  return run ? { value: Math.floor(run.value + 1e-9), steps: run.steps } : { value: null, steps: "" };
}

/** A row with n more on its flat part, whichever way that part is written. */
function withFlat(entry, n) {
  if (!n) return entry;
  const tail = ` ${n < 0 ? "-" : "+"} ${Math.abs(n)}`;
  if (entry.kind === "fixed" && entry.useFormula) return { ...entry, formula: `(${entry.formula})${tail}` };
  if (hasAdds(entry)) return { ...entry, adds: entry.adds.trim() ? `(${entry.adds})${tail}` : String(n) };
  return { ...entry, bonus: (entry.bonus ?? 0) + n };
}
/**
 * Special rules (levels, charge, combo) raise a row while the game runs: entry.raise = { dice, add, pct }, never stored.
 * Percent becomes a flat bonus of that share of the average roll, so the card still reads "3d6 + 7".
 */
function raised(entry, stats) {
  const { dice = 0, add = 0, pct = 0 } = entry.raise;
  let e = { ...entry, raise: undefined };
  const isDice = (e.kind ?? "dice") === "dice";
  if (dice && isDice) {
    const count = e.mode === "fixed" ? e.count : attrDice(stats, e.countFrom);
    if (count !== null) e = { ...e, mode: "fixed", count: Math.min(100, Math.max(0, count + dice)) };
  }
  if (!pct) return withFlat(e, add);
  const r = resolveDice(e, stats);
  const lo = r.min ?? r.baseMin, hi = r.max ?? r.baseMax;
  return withFlat(e, add + (Number.isFinite(lo) && Number.isFinite(hi) ? Math.round((lo + hi) / 2 * pct / 100) : 0));
}

export function resolveDice(entry, stats, { modifierName = null, formulaWords = null } = {}) {
  if (entry.raise) return resolveDice(raised(entry, stats), stats, { modifierName, formulaWords });
  // ADR 0018: Range (a random number between two) and Fixed (a number, or a formula) besides Dice.
  if (entry.kind === "range") return resolveRange(entry, stats, modifierName);
  if (entry.kind === "fixed") return resolveFixed(entry, stats, modifierName, formulaWords);
  const count = entry.mode === "fixed" ? entry.count : attrDice(stats, entry.countFrom);
  const modifier = modifiersOf(entry, stats);
  const bonus = bonusOf(entry);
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
    baseMax: modifier === null && count !== null ? count * entry.faces + bonus : null,
    parts: partsOf(entry, stats)
  };
}

const signed = (n) => `${n > 0 ? "+" : "−"} ${Math.abs(n)}`;
const plus = (flat) => (flat ? ` ${signed(flat)}` : "");

/** Range: min–max (+ modifier). Rolled as 1d(max−min+1) + (min−1) + flat, so the chat shows a real roll. */
function resolveRange(entry, stats, modifierName) {
  const lo = Math.min(entry.min ?? 1, entry.max ?? 10);
  const hi = Math.max(entry.min ?? 1, entry.max ?? 10);
  const modifier = modifiersOf(entry, stats);
  const bonus = bonusOf(entry);
  const flat = modifier === null ? null : modifier + bonus;
  const known = flat !== null;
  const span = `${lo}–${hi}`;
  const shift = (f) => lo - 1 + f;
  const rollText = known ? (hi === lo ? `${lo + flat}` : `1d${hi - lo + 1}${shift(flat) ? (shift(flat) > 0 ? `+${shift(flat)}` : `${shift(flat)}`) : ""}`) : null;
  return {
    kind: "range", count: null, faces: null, modifier, bonus, flat, known,
    min: known ? lo + flat : null, max: known ? hi + flat : null,
    formula: known ? `${span}${plus(flat)}` : `${span} + ${modifierName || "?"}${bonus ? ` ${signed(bonus)}` : ""}`,
    base: known ? null : `${span}${plus(bonus)}`, baseMin: known ? null : lo + bonus, baseMax: known ? null : hi + bonus,
    roll: rollText, parts: partsOf(entry, stats)
  };
}

/**
 * Fixed: a number (+ modifier), or a formula (stats.formula: { resolve, nameOf } from the owner). The result is
 * rounded down. formulaWords(text) writes the formula with names when nobody owns the item.
 */
function resolveFixed(entry, stats, modifierName, formulaWords) {
  if (entry.useFormula) {
    const run = stats?.formula ? runFormulaOf(entry.formula, stats.formula) : null;
    const words = formulaWords?.(entry.formula) || "?";
    if (!run) return { kind: "fixed", count: null, faces: null, modifier: null, bonus: 0, flat: null, known: false, min: null, max: null, formula: words, base: null, baseMin: null, baseMax: null, roll: null, steps: words };
    const v = Math.floor(run.value + 1e-9);
    return { kind: "fixed", count: null, faces: null, modifier: 0, bonus: 0, flat: v, known: true, min: v, max: v, formula: String(v), base: null, baseMin: null, baseMax: null, roll: `${v}`, steps: run.steps };
  }
  const amount = entry.amount ?? 0;
  const modifier = modifiersOf(entry, stats);
  const bonus = bonusOf(entry);
  const known = modifier !== null;
  const v = known ? amount + modifier + bonus : null;
  return {
    kind: "fixed", count: null, faces: null, modifier, bonus, flat: v, known, min: v, max: v,
    formula: known ? String(v) : `${amount} + ${modifierName || "?"}${bonus ? ` ${signed(bonus)}` : ""}`,
    base: known ? null : `${amount + bonus}`, baseMin: null, baseMax: null, roll: known ? `${v}` : null, parts: partsOf(entry, stats)
  };
}

function runFormulaOf(text, scope) {
  const p = parseFormula(text ?? "");
  if (!p.ok || !p.ast) return null;
  // Like evaluateCalculated: a result too big to be a number (Infinity) is 0.
  const value = evaluate(p.ast, scope.resolve);
  return { value: Number.isFinite(value) ? value : 0, steps: describe(p.ast, scope.nameOf, (r) => scope.resolve(r) ?? 0) };
}

/** "From attribute": the attribute's dice (owner 2026-12-05: never its value); a plain dnd5e ability has no dice, so its value. */
function attrDice(stats, key) {
  const a = stats?.attributes?.[key];
  const v = Number.isInteger(a?.dice) ? a.dice : a?.value;
  return Number.isInteger(v) && v >= 0 ? Math.min(v, 100) : null;
}

/** Board 109 A: the row's modifier plus the one it also adds (a proficiency). null when either cannot be read yet. */
function modifiersOf(entry, stats) {
  if (hasAdds(entry)) return addsRun(entry, stats).value;
  const a = modifierValue(entry.modifier, stats);
  const b = alsoValue(entry.also, stats);
  return a === null || b === null ? null : a + b;
}

/**
 * Where the added numbers come from, for the card, tooltip and roll ("Strength +3 · Swords +2"): one part per
 * modifier that is not none. → [{ kind, key, value | null }]
 */
export function partsOf(entry, stats) {
  if (hasAdds(entry)) return [];
  return [entry.modifier, entry.also].filter((m) => m && m.kind !== "none" && m.key).map((m) => ({ kind: m.kind, key: m.key, value: m === entry.also ? alsoValue(m, stats) : modifierValue(m, stats), label: (m.kind === "attribute" ? stats?.attributes : stats?.proficiencies)?.[m.key]?.label ?? null }));
}

/** The "Also add" proficiency: one the owner no longer has (deleted, switched off) adds 0 instead of blocking the roll. */
function alsoValue(also, stats) {
  if (also?.kind === "proficiency" && stats?.proficiencies && !Object.hasOwn(stats.proficiencies, also.key)) return 0;
  return modifierValue(also, stats);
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
