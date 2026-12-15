/**
 * Roll cards (board 55 B, owner 2026-11-14). Pure. What a roll shows: each die as its face, the bonuses, the total.
 * terms: a Roll's JSON terms ({ class: "Die", faces, modifiers, results: [{ result, active, discarded }] },
 *        { class: "OperatorTerm", operator }, { class: "NumericTerm", number, options: { flavor } }, …)
 * o: { total, damage } → { dice, bonus, total, kind: "check" | "damage", tag: "advantage" | "disadvantage" | null,
 *       nat: "20" | "1" | null }
 */
export const MAX_DICE = 12;

export function rollView(terms, { total, damage = false } = {}) {
  const dice = [];
  const bonus = [];
  let sign = "+";
  let tag = null;
  let nat = null;
  for (const t of Array.isArray(terms) ? terms : []) {
    const cls = t?.class ?? "";
    if (cls === "OperatorTerm") { sign = t.operator === "-" ? "−" : "+"; continue; }
    if (cls === "NumericTerm" || cls === "NumberTerm") {
      const n = Number(t.number);
      // Owner 2026-12-13: a bonus says what it is ("+4 DEX") when the roll named it.
      const fl = !damage && typeof t.options?.flavor === "string" ? t.options.flavor.trim() : ""; // damage: the type is a tag
      if (Number.isFinite(n) && n !== 0) bonus.push(`${n < 0 ? (sign === "−" ? "+" : "−") : sign}${Math.abs(n)}${fl ? ` ${fl}` : ""}`);
      sign = "+";
      continue;
    }
    if (cls === "Die" || Number.isInteger(t?.faces)) {
      const mods = (t.modifiers ?? []).join(" ");
      if (t.faces === 20 && /\bkh/.test(mods) && (t.results?.length ?? 0) > 1) tag = "advantage";
      if (t.faces === 20 && /\bkl/.test(mods) && (t.results?.length ?? 0) > 1) tag = "disadvantage";
      // Owner 2026-12-13: the dice say what was rolled ("1d20" before its faces), the first die of each term carries it.
      const term = `${Number.isInteger(t.number) ? t.number : (t.results?.length || 1)}d${t.faces}${mods ? mods.replace(/\s+/g, "") : ""}`;
      let first = true;
      for (const r of t.results ?? []) {
        if (dice.length >= MAX_DICE) break;
        const kept = r.active !== false && !r.discarded;
        dice.push({ face: Number.isFinite(r.result) ? r.result : "?", faces: t.faces, kept, minus: sign === "−", term: first ? term : null });
        first = false;
        if (t.faces === 20 && kept && !damage && nat === null) nat = r.result === 20 ? "20" : r.result === 1 ? "1" : null;
      }
      sign = "+";
    }
  }
  return { dice, bonus, total: Number.isFinite(total) ? Math.round(total) : null, kind: damage ? "damage" : "check", tag, nat };
}
