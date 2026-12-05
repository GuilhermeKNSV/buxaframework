import { ruleOf } from "./defaults.mjs";
import { hasTest } from "./attacks.mjs";
import { resolveDice } from "../items/dice.mjs";
import { damageColorOf } from "../items/damage-types.mjs";
import { costText, paysSomething } from "../items/roll-plan.mjs";

/**
 * What an attack does, in words (board 112, option A). Pure. Used by the inventory hover preview (one line per attack:
 * name, test in short, cost, then its results in short) and the item sheet's Attacks section (the test in words, then
 * one "when → what" row per result; module defaults the item does not override are shown muted). Never the settings.
 * o: { defaults: combat defaults, L, F, stats, short(modifier) → "STR", resource(id) → { label, color },
 *      damageNames, damageColors, effectName(uuid) → string | null, catName(id)? → string }
 * → { id, name, test: "STR vs AGI", testLong: "1d20 + STR vs their 1d20 + AGI", costs: [{ text, color, when }],
 *     rows: [{ when, what: [{ text, color }], muted }] }
 */
export function attackSummary(attack, o) {
  const { L, F } = o;
  const t = hasTest(attack) ? attack.test : null;
  const mod = (p) => [p?.modifier, p?.also].filter((m) => m && m.kind !== "none").map((m) => o.short(m)).filter(Boolean);
  const dice = (p) => [`${p.count}d${p.faces}`, ...mod(p), ...(p.bonus ? [String(p.bonus)] : [])].join(" + ").replace(/\+ -/g, "− ");
  let test = "";
  let testLong = "";
  if (t) {
    const cd = t.against === "cd" ? F(`BUXA.Atk.Cd.${t.cd?.op ?? "atLeast"}`, { v: t.cd?.value ?? "?", max: t.cd?.max ?? "?" }) : "";
    const mine = mod(t).join(" + ") || `${t.count}d${t.faces}`;
    const theirs = cd || mod(t.counter).join(" + ") || `${t.counter?.count ?? 1}d${t.counter?.faces ?? 20}`;
    test = cd ? `${mine} ${cd}` : `${mine} ${L("BUXA.Atk.Sum.vs")} ${theirs}`;
    testLong = cd ? `${dice(t)} ${cd}` : F("BUXA.Atk.Sum.VsTheir", { mine: dice(t), theirs: dice(t.counter ?? {}) });
  }
  const costs = (attack.costs ?? []).filter(paysSomething).map((c) => {
    const r = o.resource(c.resource) ?? {};
    return { text: `${costText(c, L)} ${r.label ?? c.resource}`, color: r.color ?? "", when: c.when ?? "use", whenText: L(`BUXA.Atk.Sum.Pay.${c.when ?? "use"}`) };
  });
  const rows = attack.results.map((r) => ({ when: whenOf(r, t, o), what: whatOf(r, o), muted: false }));
  // Step 9: advantage or disadvantage against a category reads as what happens ("vs Spiders: advantage").
  for (const x of t?.vsCats ?? []) rows.push({ when: F("BUXA.Atk.Sum.VsCat", { name: o.catName?.(x.cat) ?? x.cat }), what: [{ text: L(`BUXA.Cmb.Mode.${x.mode}`).toLowerCase(), color: "" }], muted: false });
  if (t) rows.push(...defaultRows(attack, t, o));
  return { id: attack.id, name: attack.name, test, testLong, costs, rows };
}

function whenOf(r, t, { L }) {
  if (r.on === "range") {
    const span = r.to === null || r.to === undefined ? `${r.from}+` : r.from === r.to ? `${r.from}` : `${r.from}–${r.to}`;
    return [span, r.name].filter(Boolean).join(" ");
  }
  if (r.on === "crit" || r.on === "fumble") return [natural(r.on, t, L), r.name].filter(Boolean).join(" · ");
  return r.name || L(`BUXA.Cmb.On.${r.on}`);
}

const natural = (on, t, L) => `${L("BUXA.Atk.Sum.Natural")} ${on === "crit" ? (t?.critAt ?? t?.faces ?? 20) : (t?.fumbleAt ?? 1)}`;

/** The pieces of what a result does: each dice line (its type in its colour), the effects it attaches, a steal. */
function whatOf(r, o) {
  const out = [];
  for (const d of r.dice ?? []) {
    const f = resolveDice(d, o.stats ?? null, { modifierName: d.modifier && d.modifier.kind !== "none" ? o.short(d.modifier) : null }).formula;
    out.push({ text: f, color: "" });
    if (d.label) out.push({ text: d.label, color: damageColorOf(d.label, o.damageNames ?? {}, o.damageColors) });
  }
  const fx = (r.attached ?? []).map((a) => o.effectName?.(a.uuid)).filter(Boolean);
  const st = (r.stacks ?? []).map((s) => { const n = o.effectName?.(s.uuid); return n ? `${n} ×${s.n ?? 1}` : null; }).filter(Boolean);
  for (const name of [...fx, ...st]) out.push({ text: name, color: "var(--bxf-accent)", sep: true });
  if (r.steal) {
    const res = o.resource(r.steal.resource) ?? {};
    out.push({ text: o.F(r.steal.amount === "damage" ? "BUXA.Atk.Sum.StealDamage" : "BUXA.Atk.Sum.Steal", { n: r.steal.amount, resource: res.label ?? r.steal.resource }), color: res.color ?? "", sep: true });
  }
  return out;
}

/** Module rules the item leaves on default, so the player knows them without the item saying anything (board 112). */
function defaultRows(attack, t, o) {
  const { L, defaults } = o;
  const has = (on) => attack.results.some((r) => r.on === on);
  const rows = [];
  const crit = ruleOf(t, "crit", defaults);
  if (!has("crit")) rows.push({ when: natural("crit", t, L), what: [{ text: L(`BUXA.Atk.Sum.Crit.${crit}`), color: "" }], muted: true });
  const fumble = ruleOf(t, "fumble", defaults);
  if (!has("fumble")) rows.push({ when: natural("fumble", t, L), what: [{ text: L(`BUXA.Atk.Sum.Fumble.${fumble}`), color: "" }], muted: true });
  if (t.against === "actor" && !has("dodged") && ruleOf(t, "dodged", defaults) === "half") rows.push({ when: L("BUXA.Cmb.On.dodged"), what: [{ text: L("BUXA.Atk.Sum.Half"), color: "" }], muted: true });
  return rows;
}

/** Short results for the hover preview: the item's own rows only, "when what" on one line each. */
export function shortRows(summary) {
  return summary.rows.filter((r) => !r.muted).map((r) => ({ when: r.when, what: r.what }));
}
