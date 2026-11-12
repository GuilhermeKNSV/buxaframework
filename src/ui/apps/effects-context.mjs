import { RARITIES, rarityColorVar } from "../../core/rarity.mjs";
import { EFFECT_MODES, TRIGGERS, STACK_RULES, NATURES, describeEffect } from "../../core/effects/template.mjs";

/**
 * Effects window views (M5-5; design m5/EffectWindow, board 11). Pure.
 * Rows: [{ id, name, img, rarity, effect }]. o: { L, F, resources [{id,label}], attributes [{key,label}] }
 */
const sayOpts = (o) => ({
  L: o.L, F: o.F,
  resource: (id) => o.resources.find((r) => r.id === id)?.label ?? id,
  attribute: (k) => o.attributes.find((a) => a.key === k)?.label ?? k,
  field: (f) => o.L(`BUXA.Fx.Field.${f}`)
});

/** One short line under a name in the list: "Timed · 3 turns · stacks ×3". */
export function shortLine(e, { L, F }) {
  const bits = [L(`BUXA.Fx.Mode.${e.mode}`)];
  if (e.mode === "timed") bits.push(F("BUXA.Fx.Turns", { n: e.turns }));
  bits.push(e.stack.rule === "stack" ? F("BUXA.Fx.StacksX", { n: e.stack.max }) : L(`BUXA.Fx.Stack.${e.stack.rule}`).toLowerCase());
  return bits.join(" · ");
}

export function buildEffectListView(rows, s, o) {
  const q = (s.search ?? "").trim().toLowerCase();
  const shown = rows
    .filter((r) => (s.filter === "all" || r.effect.mode === s.filter) && (!q || r.name.toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name));
  return {
    search: s.search ?? "",
    filters: ["all", ...EFFECT_MODES].map((v) => ({ value: v, label: o.L(`BUXA.Fx.Filter.${v}`), on: s.filter === v })),
    rows: shown.map((r) => ({ id: r.id, uuid: r.uuid, name: r.name, img: r.img, color: rarityColorVar(r.rarity), line: shortLine(r.effect, o), on: r.id === s.selected })),
    empty: !rows.length, noMatch: rows.length > 0 && !shown.length,
    count: o.F("BUXA.Fx.Count", { n: rows.length })
  };
}

const seg = (path, values, current, label) => values.map((v) => ({ path, value: v, on: v === current, label: label(v) }));

/** d: { name, img, rarity, effect, description, dirty } · errors: { path: message } */
export function buildEffectEditorView(d, errors, o) {
  const { L } = o;
  const e = d.effect;
  const err = (p) => errors[p] ?? "";
  const resOpts = (cur) => o.resources.map((r) => ({ value: r.id, label: r.label, selected: r.id === cur }));
  const triggers = TRIGGERS.map((t) => {
    const tr = e.triggers[t];
    return {
      id: t, label: L(`BUXA.Fx.When.${t}`), on: tr.on, open: tr.on,
      payloads: tr.payloads.map((p, i) => {
        const base = `effect.triggers.${t}.payloads.${i}`;
        if (p.kind === "roll") return { roll: true, i, t, base, formula: p.formula, label: p.label ?? "", err: err(`${base}.formula`) };
        return {
          roll: false, i, t, base, label: p.label ?? "",
          ops: seg(`${base}.op`, ["fill", "drain"], p.op, (v) => L(`BUXA.Fx.Op.${v}`)),
          modes: seg(`${base}.amount.mode`, ["flat", "percent", "dice"], p.amount.mode, (v) => L(`BUXA.Fx.Amt.${v}`)),
          resources: resOpts(p.resource), value: p.amount.value, dice: p.amount.mode === "dice",
          err: err(`${base}.amount.value`) || err(`${base}.resource`)
        };
      })
    };
  });
  const attrs = (cur) => o.attributes.flatMap((a) => ["value", "mod"].map((f) => ({ value: `${a.key}:${f}`, label: `${a.label} ${L(`BUXA.Fx.Field.${f}`)}`, selected: cur === `${a.key}:${f}` })));
  return {
    name: d.name, img: d.img, color: rarityColorVar(d.rarity), dirty: d.dirty,
    rarities: RARITIES.map((r) => ({ value: r, label: L(`BUXA.Rarity.${r}`), selected: r === d.rarity })),
    modes: seg("effect.mode", EFFECT_MODES, e.mode, (v) => L(`BUXA.Fx.Mode.${v}`)),
    timed: e.mode === "timed", turns: e.turns,
    countAt: seg("effect.countAt", ["start", "end"], e.countAt, (v) => L(`BUXA.Fx.CountAt.${v}`)),
    turnRule: seg("effect.turnRule", ["own", "every"], e.turnRule, (v) => L(`BUXA.Fx.TurnRule.${v}`)),
    stackRules: seg("effect.stack.rule", STACK_RULES, e.stack.rule, (v) => L(`BUXA.Fx.Stack.${v}`)),
    stacking: e.stack.rule === "stack", max: e.stack.max,
    natures: seg("effect.nature", NATURES, e.nature ?? "helpful", (v) => L(`BUXA.Fx.NatureIs.${v}`)),
    natureHint: L(`BUXA.Fx.NatureHint.${e.nature ?? "helpful"}`),
    tickLabel: e.tickLabel,
    triggers,
    modifiers: e.modifiers.map((m, i) => ({ i, targets: attrs(`${m.target.key}:${m.target.field}`), modes: seg(`effect.modifiers.${i}.mode`, ["flat", "percent"], m.mode, (v) => L(`BUXA.Fx.Amt.${v}`)), value: m.value, err: err(`effect.modifiers.${i}.value`) || err(`effect.modifiers.${i}.target`) })),
    canModify: o.attributes.length > 0,
    description: d.description,
    discovery: seg("effect.discovery", ["revealed", "locked", "hidden", "gmOnly"], e.discovery, (v) => L(`BUXA.Config.Discovery.${v}`)),
    err: { name: err("name"), turns: err("effect.turns"), max: err("effect.stack.max"), tickLabel: err("effect.tickLabel") },
    problems: Object.keys(errors).length,
    summary: { name: d.name || L("BUXA.Fx.Unnamed"), sub: `${L(`BUXA.Rarity.${d.rarity}`)} · ${L(`BUXA.Fx.Mode.${e.mode}`)}`, lines: describeEffect(e, sayOpts(o)) }
  };
}
