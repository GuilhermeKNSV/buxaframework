import { rarityLists } from "../base/rarity-lists.mjs";
import { STAT_KEYS, FLAT_ONLY, PERCENT_STAT } from "../../core/gives/catalog.mjs";
import { CAT_FIELDS, ROLL_MODE_FIELDS, isRollModeTarget } from "../../core/categories/categories.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { TRIGGERS, STACK_RULES, NATURES, describeEffect } from "../../core/effects/template.mjs";
import { isStack, SCALES } from "../../core/effects/stacks.mjs";
import { RULE_WHEN, REACH_MODES, RULE_DO } from "../../core/effects/rules.mjs";
import { DAMAGE_TYPES } from "../../core/effects/extras.mjs";
import { STACK_WHEN } from "../../core/effects/life.mjs";
import { buildExtrasView } from "./effects-extras-view.mjs";
import { lifeView } from "./effects-life-view.mjs";

/**
 * Effects window views (M5-5; design m5/EffectWindow, board 11). Pure.
 * Rows: [{ id, name, img, rarity, effect }]. o: { L, F, resources [{id,label}], attributes [{key,label}] }
 */
export const sayOpts = (o) => ({
  L: o.L, F: o.F,
  resource: (id) => o.resources.find((r) => r.id === id)?.label ?? id,
  attribute: (k) => o.attributes.find((a) => a.key === k)?.label ?? k,
  field: (f) => o.L(`BUXA.Fx.Field.${f}`),
  cat: (k) => o.cats?.find((x) => x.id === k)?.name ?? k,
  nameOf: (uuid) => o.effectName?.(uuid) ?? "?",
  dtype: (t) => o.dtypes?.find((d) => d.id === t)?.label?.toLowerCase() ?? t,
  status: (s) => o.statuses?.find((x) => x.id === s)?.label ?? s,
  resources: o.resources, attributes: o.attributes, cats: o.cats, statuses: o.statuses, dtypes: o.dtypes
});
/** Typed damage choices for a hit point drain (empty = untyped). */
const dtypeOpts = (o, cur) => [{ value: "", label: o.L("BUXA.Fx.X.Untyped"), selected: !cur }, ...DAMAGE_TYPES.map((t) => ({ value: t, label: o.dtypes?.find((d) => d.id === t)?.label ?? t, selected: t === cur }))];

/** One short line under a name in the list: "3 turns · stacks ×3". */
export function shortLine(e, { L, F }) {
  // Board 68: a stack reads "Stack · up to 3 · 2 turns each".
  if (isStack(e)) {
    const c = e.counter ?? {};
    const t = e.mode === "timed" && c.timers !== "none" ? F(c.timers === "each" ? "BUXA.Fx.TurnsEach" : "BUXA.Fx.Turns", { n: e.turns }) : "";
    return [L("BUXA.Fx.Type.stack"), c.max > 0 ? F("BUXA.Fx.UpTo", { n: c.max }) : L("BUXA.Fx.NoMax"), t].filter(Boolean).join(" · ");
  }
  const bits = [e.mode === "timed" ? F(e.turns === 1 ? "BUXA.Fx.Turn" : "BUXA.Fx.Turns", { n: e.turns }) : L("BUXA.Fx.Filter.permanent")];
  if (e.stack?.rule === "stack") bits.push(F("BUXA.Fx.StacksX", { n: e.stack.max }));
  return bits.join(" · ");
}

export function buildEffectListView(rows, s, o) {
  const q = (s.search ?? "").trim().toLowerCase();
  const shown = rows
    .filter((r) => (s.filter === "all" || (s.filter === "stack" ? isStack(r.effect) : !isStack(r.effect) && (r.effect.mode === "timed") === (s.filter === "timed"))) && (!q || r.name.toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name));
  return {
    search: s.search ?? "",
    filters: ["all", "timed", "permanent", "stack"].map((v) => ({ value: v, label: o.L(`BUXA.Fx.Filter.${v}`), on: s.filter === v })),
    rows: shown.map((r) => ({ id: r.id, uuid: r.uuid, name: r.name, img: r.img, color: rarityColorVar(r.rarity), line: shortLine(r.effect, o), on: r.id === s.selected })),
    empty: !rows.length, noMatch: rows.length > 0 && !shown.length,
    count: o.F("BUXA.Fx.Count", { n: rows.length })
  };
}

const seg = (path, values, current, label) => values.map((v) => ({ path, value: v, on: v === current, label: label(v) }));

/** d: { name, img, rarity, effect, description, dirty } · errors: { path: message } · ui: { open, more } (the editor) */
export function buildEffectEditorView(d, errors, o, ui = {}) {
  const { L } = o;
  const e = d.effect;
  const err = (p) => errors[p] ?? "";
  const resOpts = (cur) => o.resources.map((r) => ({ value: r.id, label: r.label, selected: r.id === cur }));
  const stack = isStack(e);
  // Board 68: on a stack, every amount says how it grows with the count.
  const scaleOf = (p, t) => {
    if (!stack) return null;
    const cur = p.scale ?? (t === "start" || t === "end" || t === null ? "times" : "once");
    return { opts: SCALES.map((v) => ({ value: v, label: L(`BUXA.Fx.Scale.${v}`), selected: v === cur })), percent: cur === "percent", pct: p.pct ?? 10 };
  };
  const triggers = TRIGGERS.map((t) => {
    const tr = e.triggers[t];
    return {
      id: t, label: L(`BUXA.Fx.When.${t}`), on: tr.on, open: tr.on,
      payloads: tr.payloads.map((p, i) => {
        const base = `effect.triggers.${t}.payloads.${i}`;
        if (p.kind === "roll") return { roll: true, i, t, base, formula: p.formula, label: p.label ?? "", err: err(`${base}.formula`), scale: scaleOf(p, t) };
        if (p.kind === "cleanse") return { cleanse: true, i, t, base, tag: p.tag ?? "", label: p.label ?? "", err: err(`${base}.tag`) };
        return {
          roll: false, i, t, base, label: p.label ?? "",
          ops: seg(`${base}.op`, ["fill", "drain"], p.op, (v) => L(`BUXA.Fx.Op.${v}`)),
          modes: seg(`${base}.amount.mode`, ["flat", "percent", "dice"], p.amount.mode, (v) => L(`BUXA.Fx.Amt.${v}`)),
          resources: resOpts(p.resource), value: p.amount.value, dice: p.amount.mode === "dice", scale: scaleOf(p, t),
          dtypes: p.op === "drain" && p.resource === "hp" ? dtypeOpts(o, p.dtype) : null,
          err: err(`${base}.amount.value`) || err(`${base}.resource`)
        };
      })
    };
  });
  // What a modifier can change (the same targets items give): attributes, combat stats, resource maxima.
  const attrs = (cur) => [
    { label: L("BUXA.Gives.Group.attributes"), opts: o.attributes.flatMap((a) => ["value", "mod"].map((f) => ({ value: `attribute:${a.key}:${f}`, label: `${a.label} ${L(`BUXA.Fx.Field.${f}`)}` }))) },
    { label: L("BUXA.Gives.Group.combat"), opts: STAT_KEYS.map((k) => ({ value: `stat:${k}:value`, label: L(`BUXA.Gives.Stat.${k}`) })) },
    { label: L("BUXA.Gives.Group.resources"), opts: o.resources.map((r) => ({ value: `resource:${r.id}:value`, label: `${r.label} ${L("BUXA.Gives.Sub.max").toLowerCase()}` })) },
    // Board 95 A: things in a category, or damage against one.
    { label: L("BUXA.Gives.Group.categories"), opts: (o.cats ?? []).flatMap((x) => [...CAT_FIELDS.map((f) => ({ value: `category:${x.id}:${f}`, label: `${L("BUXA.Cat.ThingsIn")} ${x.name} · ${L(`BUXA.Cat.Field.${f}`).toLowerCase()}` })), { value: `against:${x.id}:damage`, label: `${L("BUXA.Cat.Against")} ${x.name} · ${L("BUXA.Cat.Field.damage").toLowerCase()}` }, ...ROLL_MODE_FIELDS.map((f) => ({ value: `against:${x.id}:${f}`, label: L(`BUXA.Cat.Mode.${f}`).replace("{name}", x.name) }))]) }
  ].filter((g) => g.opts.length).map((g) => ({ ...g, opts: g.opts.map((x) => ({ ...x, selected: x.value === cur })) }));
  const tKey = (t) => `${t.kind}:${t.key}`;
  const v = {
    name: d.name, img: d.img, color: rarityColorVar(d.rarity), dirty: d.dirty,
    ...rarityLists(L, d.rarity),
    // How long it lasts, in one control: a stack's timers, or turns / until removed ("passive" is an old word for that).
    lasts: stack ? seg("effect.counter.timers", ["none", "shared", "each"], e.counter.timers, (v) => L(`BUXA.Fx.Timers.${v}`)) : seg("effect.mode", ["permanent", "timed"], e.mode === "timed" ? "timed" : "permanent", (v) => L(`BUXA.Fx.Life.Lasts.${v}`)),
    timed: e.mode === "timed", turns: e.turns, hasTurns: stack ? e.counter.timers !== "none" : e.mode === "timed", hasMore: true,
    piles: stack ? seg("effect.counter.perSource", ["", "1"], e.counter.perSource === true ? "1" : "", (v) => L(`BUXA.Fx.Life.${v ? "PileEach" : "PileOne"}`)) : null,
    countAt: seg("effect.countAt", ["start", "end"], e.countAt, (v) => L(`BUXA.Fx.CountAt.${v}`)),
    turnRule: seg("effect.turnRule", ["own", "every"], e.turnRule, (v) => L(`BUXA.Fx.TurnRule.${v}`)),
    stackRules: seg("effect.stack.rule", STACK_RULES, e.stack.rule, (v) => L(`BUXA.Fx.Stack.${v}`)),
    stacking: e.stack.rule === "stack", max: e.stack.max,
    natures: seg("effect.nature", NATURES, e.nature ?? "helpful", (v) => L(`BUXA.Fx.NatureIs.${v}`)),
    tickLabel: e.tickLabel, triggers,
    modifiers: e.modifiers.map((m, i) => ({ i, scale: scaleOf(m, null), targets: attrs(`${m.target.kind}:${m.target.key}:${m.target.field}`), flatOnly: FLAT_ONLY.has(tKey(m.target)), noAmount: isRollModeTarget(m.target), pctStat: PERCENT_STAT.has(tKey(m.target)), modes: seg(`effect.modifiers.${i}.mode`, ["flat", "percent"], m.mode, (v) => L(`BUXA.Fx.Amt.${v}`)), value: m.value, err: err(`effect.modifiers.${i}.value`) || err(`effect.modifiers.${i}.target`) })),
    description: d.description,
    mapTip: seg("effect.mapTip", ["1", ""], e.mapTip === false ? "" : "1", (v) => L(`BUXA.Fx.Life.${v ? "MapTipOn" : "MapTipOff"}`)),
    discovery: seg("effect.discovery", ["revealed", "locked", "hidden", "gmOnly"], e.discovery, (v) => L(`BUXA.Config.Discovery.${v}`)),
    err: { name: err("name"), turns: err("effect.turns"), max: err("effect.stack.max"), cmax: err("effect.counter.max") },
    kinds: seg("effect.kind", ["effect", "stack"], stack ? "stack" : "effect", (v) => L(`BUXA.Fx.Type.${v}`)),
    isStack: stack,
    counter: stack ? counterView(e, o) : null,
    rules: rulesView(e, o, err, stack),
    extras: buildExtrasView(e, o, err),
    problems: Object.keys(errors).length,
    summary: { name: d.name || L("BUXA.Fx.Unnamed"), sub: `${L(`BUXA.Rarity.${d.rarity}`)} · ${L(`BUXA.Fx.NatureIs.${e.nature ?? "helpful"}`)}`, lines: describeEffect(e, sayOpts(o)) }
  };
  const payloads = Object.fromEntries(triggers.map((t) => [t.id, t.payloads]));
  return { ...v, life: lifeView(e, { payloads, modifiers: v.modifiers, rules: v.rules, extras: v.extras, counter: v.counter }, { say: sayOpts(o), L, ui, errors, lists: o.lists ?? {} }) };
}

/** The Counter section of a stack (board 68 A): max, timers, one more arrives, at the max, does something. */
function counterView(e, o) {
  const { L } = o;
  const c = e.counter;
  const timed = c.timers !== "none";
  const into = c.into?.uuid ? o.effectInfo?.(c.into.uuid) : null;
  return {
    max: c.max > 0 ? c.max : "", noMax: c.max === 0,
    timers: seg("effect.counter.timers", ["none", "shared", "each"], c.timers, (v) => L(`BUXA.Fx.Timers.${v}`)),
    timed, turns: e.turns,
    again: seg("effect.counter.again", c.timers === "shared" ? ["keep", "refresh", "extend"] : ["keep", "refresh"], c.again, (v) => L(`BUXA.Fx.AgainStack.${v}`)),
    atMax: seg("effect.counter.atMax", timed ? ["ignore", "refresh", "turn"] : ["ignore", "turn"], c.atMax, (v) => L(`BUXA.Fx.AtMax.${v}`)),
    atMaxPlain: seg("effect.counter.atMax", ["ignore", "refresh"], c.atMax, (v) => L(`BUXA.Fx.AtMax.${v}`)),
    turn: c.atMax === "turn", into: into ? { name: into.name, img: into.img } : null, intoCount: c.into?.count ?? 1, consume: c.consume !== false
  };
}

/** The Rules section of a stack (board 68 A): "When … → Do …" rows. */
function rulesView(e, o, err, stack = true) {
  const { L } = o;
  const resOpts = (cur) => o.resources.map((r) => ({ value: r.id, label: r.label, selected: r.id === cur }));
  const name = (uuid) => (uuid ? o.effectInfo?.(uuid) : null);
  return {
    list: (e.rules ?? []).map((r, i) => {
      const base = `effect.rules.${i}`;
      const w = r.when ?? {};
      return {
        i, base, stack,
        when: RULE_WHEN.filter((v) => stack || !STACK_WHEN.has(v) || v === w.kind).map((v) => ({ value: v, label: L(`BUXA.Fx.Rule.WhenPick.${v}`), selected: v === w.kind })),
        reaches: w.kind === "reaches", n: w.n ?? 3,
        // Board 95 A: "uses an item or skill" may ask for one category.
        cats: w.kind === "used" && o.cats?.length ? [{ value: "", label: L("BUXA.Cat.AnyThing"), selected: !w.cat }, ...o.cats.map((c) => ({ value: c.id, label: c.name, selected: c.id === w.cat }))] : null,
        modes: seg(`${base}.when.mode`, REACH_MODES, w.mode ?? "every", (v) => L(`BUXA.Fx.Rule.Mode.${v}`)),
        err: err(`${base}.when.n`) || err(`${base}.when`) || err(`${base}.do`),
        actions: (r.do ?? []).map((a, j) => {
          const ab = `${base}.do.${j}`;
          const row = { j, ab, kind: a.kind, label: L(`BUXA.Fx.Rule.Do.${a.kind}`), err: err(`${ab}.amount.value`) || err(`${ab}.formula`) || err(`${ab}.uuid`) || err(`${ab}.resource`) || err(`${ab}.tag`) };
          if (a.kind === "cleanse") Object.assign(row, { isCleanse: true, tag: a.tag ?? "" });
          if (a.kind === "resource") Object.assign(row, { isRes: true, ops: seg(`${ab}.op`, ["fill", "drain"], a.op, (v) => L(`BUXA.Fx.Op.${v}`)), resources: resOpts(a.resource), modes: seg(`${ab}.amount.mode`, ["flat", "percent", "dice"], a.amount?.mode, (v) => L(`BUXA.Fx.Amt.${v}`)), value: a.amount?.value, dice: a.amount?.mode === "dice",
            scale: { opts: SCALES.map((v) => ({ value: v, label: L(`BUXA.Fx.Scale.${v}`), selected: v === (a.scale ?? "once") })), percent: a.scale === "percent", pct: a.pct ?? 10 } });
          if (a.kind === "roll") Object.assign(row, { isRoll: true, formula: a.formula });
          if (a.kind === "give" || a.kind === "remove") Object.assign(row, { isPick: true, give: a.kind === "give", picked: name(a.uuid), count: a.count ?? 1 });
          if (a.kind === "take") Object.assign(row, { isTake: true, n: a.n ?? 0 });
          return row;
        }),
        add: RULE_DO.filter((k) => stack || k !== "take").map((k) => ({ kind: k, label: L(`BUXA.Fx.Rule.Add.${k}`) }))
      };
    }),
    stack
  };
}
