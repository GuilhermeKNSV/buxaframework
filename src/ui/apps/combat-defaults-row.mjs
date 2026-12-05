import { RULES, RULE_CHOICES, COMBAT_MODES, LINGER_MAX, readCombatDefaults } from "../../core/attacks/defaults.mjs";
import { isPlainObject } from "../../core/deep.mjs";

/**
 * Buxa settings → Combat: the "Combat dice" row (docs/spec/combat-dice.md). Pure.
 * Basic keeps today's item dice; Combat turns on attacks (test → results → cost). Below it, the house rule every
 * attack follows unless its own Combat page picks another one.
 */
export function combatRulesRow(key, v, L) {
  const d = readCombatDefaults(v);
  return {
    kind: "cmbRules", key, world: true, scopeText: L("BUXA.Set.World"),
    name: L("BUXA.Set.CombatDice.Name"), hint: L("BUXA.Set.CombatDice.Hint"),
    modes: COMBAT_MODES.map((m) => ({ id: m, label: L(`BUXA.Set.CombatDice.Mode.${m}`), on: d.mode === m })),
    on: d.mode === "combat",
    rules: RULES.map((r) => ({ id: r, label: L(`BUXA.Set.CombatDice.Rule.${r}`), options: RULE_CHOICES[r].map((c) => ({ id: c, label: L(`BUXA.Cmb.Rule.${r}.${c}`), on: d[r] === c })) })),
    overTokens: d.diceOverTokens, linger: d.linger, lingerMax: LINGER_MAX
  };
}

/** raw: { current, field, value } → { ok, value } with the whole setting. */
export function combatRulesValue(raw) {
  if (!isPlainObject(raw) || typeof raw.field !== "string") return { ok: false };
  const cur = readCombatDefaults(raw.current);
  let value = raw.value;
  if (raw.field === "diceOverTokens") value = value === true;
  else if (raw.field === "linger") value = Number(value);
  else if (raw.field !== "mode" && !RULES.includes(raw.field)) return { ok: false };
  const next = readCombatDefaults({ ...cur, [raw.field]: value });
  return next[raw.field] === value ? { ok: true, value: next } : { ok: false };
}
