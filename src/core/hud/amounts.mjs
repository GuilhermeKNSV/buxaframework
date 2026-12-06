/**
 * Resource amounts typed or clicked on the token card (board 72 A, owner 2026-11-22). Pure.
 * Typed: "−12" / "-12" (take), "+5" (give), "=30" (set to), "12" (take in Damage mode, set in Set mode),
 * dice anywhere a number goes: "2d6", "-1d8+2", "+2d4". → { ok, kind: "delta" | "set", sign, number?, dice? }
 */
const DICE = /^\d{0,3}d\d{1,4}([+-]\d{1,4})?$/i;
const NUM = /^\d{1,7}$/;

export function parseAmount(text, mode = "damage") {
  const s = String(text ?? "").replace(/\s+/g, "").replace(/[−–]/g, "-");
  if (!s) return { ok: false };
  let kind;
  let sign;
  let body;
  if (s.startsWith("=")) { kind = "set"; sign = 1; body = s.slice(1); }
  else if (s.startsWith("+")) { kind = "delta"; sign = 1; body = s.slice(1); }
  else if (s.startsWith("-")) { kind = "delta"; sign = -1; body = s.slice(1); }
  else if (mode === "set") { kind = "set"; sign = 1; body = s; }
  else { kind = "delta"; sign = -1; body = s; }
  if (NUM.test(body)) return { ok: true, kind, sign, number: Number(body) };
  if (DICE.test(body)) return { ok: true, kind, sign, dice: body.toLowerCase() };
  return { ok: false };
}

/**
 * What one change does to one resource. r = { value, max, hp (linked to dnd5e HP) } · amount: a rolled or typed number
 * · mode "damage" (through dnd5e for HP: temp HP, damage reduction, "damage taken %" and stack rules all react) |
 * "set" (the number is written as it is).
 * → { via: "damage", amount } (dnd5e applyDamage: > 0 damage, < 0 healing) | { via: "set", value } | { via: "none" }
 */
export function planChange(r, parsed, amount, mode = "damage") {
  if (!parsed?.ok || !Number.isFinite(amount)) return { via: "none" };
  const clamp = (v) => Math.max(0, Math.min(r.max, Math.round(v)));
  if (parsed.kind === "set") {
    const value = clamp(amount);
    return value === r.value ? { via: "none" } : { via: "set", value };
  }
  const delta = parsed.sign * Math.abs(Math.round(amount));
  if (!delta) return { via: "none" };
  if (mode === "damage" && r.hp) return { via: "damage", amount: -delta };
  const value = clamp(r.value + delta);
  return value === r.value ? { via: "none" } : { via: "set", value };
}

/** The bar's preview while typing: where the value would land (dice: unknown → null). */
export function previewOf(r, parsed) {
  if (!parsed?.ok || parsed.dice) return null;
  const v = parsed.kind === "set" ? parsed.number : r.value + parsed.sign * parsed.number;
  return Math.max(0, Math.min(r.max, v));
}

/** Quick buttons, from the world setting (GM): up to 4 steps, each 1..9999. Default −10 −5 −1 / +1 +5 +10. */
export function quickSteps(raw) {
  const list = Array.isArray(raw) ? raw.map(Number).filter((n) => Number.isInteger(n) && n > 0 && n < 10000) : [];
  const steps = [...new Set(list)].sort((a, b) => b - a).slice(0, 4);
  return steps.length ? steps : [10, 5, 1];
}

/** A roll bonus typed on an NPC action row ("+ 2", "−3", "- 3"): the number, NaN when not a number. */
export function parseBonus(text) {
  return Number(String(text ?? "").replace(/[−–]/g, "-").replace(/\s+/g, ""));
}
