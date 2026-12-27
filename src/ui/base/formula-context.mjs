import { formulaNames, resolverFor } from "../../core/progression/calculated.mjs";
import { parseFormula, describe, evaluate, lastName } from "../../core/formula/formula.mjs";

/**
 * What formulas can use in this world (ADR 0018), set once at startup so every window's formula box, the item card
 * and item use read the same names: the progression config's attributes, resources, calculated values…
 * setupFormulaContext({ registry, progression, env })
 */
const ctx = { registry: null, progression: null, env: null };

export function setupFormulaContext(deps) {
  Object.assign(ctx, deps);
}

const cfg = () => ctx.registry?.get?.("progression") ?? null;

/** The world's progression config (resources, attributes…), or null before setup. */
export const worldProgression = () => cfg();

/** Names for the formula box. */
export function worldFormulaNames() {
  const c = cfg();
  return c ? formulaNames(c) : [];
}

/** Attributes dice can add (Buxa attributes, D&D-linked or Buxa only). → [{ key, label }] | null */
export function worldAttributes() {
  const c = cfg();
  return c ? c.attributes.map((a) => ({ key: a.id, label: a.label })) : null;
}

/** Buxa proficiencies a dice row can also add (board 109 A). → [{ key, label }] (none while proficiencies are off) */
export function worldProficiencies() {
  const p = cfg()?.proficiencies;
  return p?.enabled ? (p.entries ?? []).filter((e) => e.enabled !== false).map((e) => ({ key: e.id, label: e.label })) : [];
}

/** One character's numbers for formulas. → { resolve, nameOf } | null */
export function formulaScope(actor) {
  if (!actor || !ctx.progression) return null;
  try {
    const st = ctx.progression.state(actor);
    const names = new Map(formulaNames(st.cfg).map((n) => [n.ref, n.label]));
    const key = (r) => (r.kind === "lv" ? "lv" : `${r.kind}:${r.id}${r.field ? `.${r.field}` : ""}`);
    return { resolve: resolverFor(st, st.calcValues ?? {}), nameOf: (r) => names.get(key(r)) ?? "?" };
  } catch { return null; }
}

/** An actor's dice numbers and formula scope (services/progression diceStats). */
export const diceStatsOf = (actor) => (actor && ctx.progression?.diceStats ? ctx.progression.diceStats(actor) : null);

/** Example character for the live answer: the first player character. */
export function exampleCharacter() {
  const actors = ctx.env?.game?.actors?.contents ?? [];
  const actor = actors.find((a) => a.type === "character" && a.hasPlayerOwner) ?? actors.find((a) => a.type === "character");
  const scope = formulaScope(actor);
  return scope ? { name: actor.name, resolve: scope.resolve } : null;
}

/** A formula written with names (no character): "FOR + Ki Efetivo ÷ 2". */
/** The words, or the equation as written when it can't be read. */
export const formulaSays = (text) => { try { return formulaWords(text) || text; } catch { return text; } };
export function formulaWords(text, extra = []) {
  const p = parseFormula(text);
  if (!p.ok || !p.ast) return "";
  const names = new Map([...worldFormulaNames(), ...extra].map((n) => [n.ref, n.label]));
  const key = (r) => (r.kind === "lv" ? "lv" : `${r.kind}:${r.id}${r.field ? `.${r.field}` : ""}`);
  return describe(p.ast, (r) => (r.kind === "l" ? lastName(r.id) : names.get(key(r)) ?? "?"));
}

/** Evaluate with a scope. → { value, steps } | null */
export function runFormula(text, scope) {
  const p = parseFormula(text);
  if (!p.ok || !p.ast || !scope) return null;
  return { value: evaluate(p.ast, scope.resolve), steps: describe(p.ast, scope.nameOf, (r) => scope.resolve(r) ?? 0) };
}
