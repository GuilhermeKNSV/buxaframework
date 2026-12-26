import { TRIGGERS, EFFECT_LIMITS, newPayload, payloadSay, modifierSay } from "./template.mjs";
import { describeExtras, endsOf, extraOf, guardOf } from "./extras.mjs";
import { describeRule, newRule, newAction, detonateRule, RULE_WHEN, RULE_LIMITS } from "./rules.mjs";
import { isStack } from "./stacks.mjs";
import { STAT_KEYS } from "../gives/catalog.mjs";
import { plusEdit } from "../options/plus.mjs";
import { settingsFor } from "../options/schema.mjs";

/**
 * An effect as its life (owner pick board 128 A, 2026-12-23): five moments, each with the lines it has and the ones it
 * can still get. Every option of an effect is one line, so the editor shows only what is used. Pure.
 *
 * Line ids: "pay:<trigger>:<index>" · "mod:<index>" · "rule:<index>" · "one:<option>" · "plus:<special rule>".
 * o: the words' options (describeEffect) + { resources, attributes, cats, statuses, dtypes }.
 */
export const MOMENTS = Object.freeze(["land", "turn", "while", "event", "end"]);
const PAY_AT = { apply: "land", start: "turn", end: "turn", remove: "end" };
const RULE_AT = { applied: "land", turnStart: "turn", turnEnd: "turn", expires: "end", zero: "end" };
const PLUS_AT = { delay: "land", reveal: "land", contagious: "turn", ramp: "turn", link: "while", deathless: "while", compel: "while", mix: "event", becomes: "end", fade: "end" };
/** Events that only mean something for a count (stacks). */
export const STACK_WHEN = new Set(["added", "reaches", "atMax", "overMax", "zero"]);

const extra = (e, k, v) => ({ ...e, extra: { ...extraOf(e), [k]: v } });
const ends = (e, k, v) => ({ ...e, ends: { ...endsOf(e), [k]: v } });
const counter = (e, k, v) => ({ ...e, counter: { ...e.counter, [k]: v } });
const harmful = (e) => (e.nature ?? "helpful") === "harmful";

/** The options that are there once: where they sit, whether they are on, how to start and stop them, what to say. */
const ONE = {
  shield: { at: "land", on: (e) => Boolean(extraOf(e).shield), start: (e) => extra(e, "shield", { mode: "flat", value: 10 }), stop: (e) => extra(e, "shield", null), say: (e) => ({ extra: { shield: extraOf(e).shield } }), path: "extra.shield" },
  resistable: { at: "land", if: harmful, on: (e) => e.resistable === true && harmful(e), start: (e) => ({ ...e, resistable: true }), stop: (e) => ({ ...e, resistable: false }), say: () => ({ nature: "harmful", resistable: true }), flat: true },
  group: { at: "land", on: (e) => Boolean(e.group), start: (e) => e, stop: (e) => ({ ...e, group: "" }), say: (e) => ({ group: e.group }), path: "group" },
  decay: { at: "turn", if: isStack, on: (e) => isStack(e) && e.counter.decay > 0, start: (e) => counter(e, "decay", 1), stop: (e) => counter(e, "decay", 0), say: (e) => ({ counter: { decay: e.counter.decay } }), path: "counter.decay" },
  tick: { at: "turn", on: (e) => Boolean(e.tickLabel), start: (e) => e, stop: (e) => ({ ...e, tickLabel: "" }), text: (e, o) => o.F("BUXA.Fx.Life.TickSay", { name: e.tickLabel }), path: "tickLabel" },
  statuses: { at: "while", on: (e) => extraOf(e).statuses.length > 0, start: (e) => e, stop: (e) => extra(e, "statuses", []), say: (e) => ({ extra: { statuses: extraOf(e).statuses } }), words: (o) => o.statuses, path: "extra.statuses" },
  dtypes: { at: "while", on: (e) => ["resist", "immune", "vuln"].some((k) => extraOf(e)[k].length), start: (e) => e, stop: (e) => ({ ...e, extra: { ...extraOf(e), resist: [], immune: [], vuln: [] } }), say: (e) => { const { resist, immune, vuln } = extraOf(e); return { extra: { resist, immune, vuln } }; }, words: (o) => o.dtypes, path: "extra.resist" },
  blocks: { at: "while", on: (e) => Boolean(extraOf(e).blocks), start: (e) => e, stop: (e) => extra(e, "blocks", null), say: (e) => ({ extra: { blocks: extraOf(e).blocks } }), path: "extra.blocks" },
  lifesteal: { at: "while", on: (e) => extraOf(e).lifesteal > 0, start: (e) => extra(e, "lifesteal", 10), stop: (e) => extra(e, "lifesteal", 0), say: (e) => ({ extra: { lifesteal: extraOf(e).lifesteal } }), path: "extra.lifesteal" },
  reflect: { at: "while", on: (e) => extraOf(e).reflect > 0, start: (e) => extra(e, "reflect", 10), stop: (e) => extra(e, "reflect", 0), say: (e) => ({ extra: { reflect: extraOf(e).reflect } }), path: "extra.reflect" },
  healTaken: { at: "while", on: (e) => Boolean(extraOf(e).healTaken), start: (e) => extra(e, "healTaken", harmful(e) ? -50 : 25), stop: (e) => extra(e, "healTaken", 0), say: (e) => ({ extra: { healTaken: extraOf(e).healTaken } }), path: "extra.healTaken" },
  aura: { at: "while", on: (e) => Boolean(e.aura), start: (e) => ({ ...e, aura: { radius: 2, who: "allies", give: "", self: false } }), stop: (e) => ({ ...e, aura: null }), say: (e) => ({ aura: e.aura }), path: "aura" },
  tint: { at: "while", on: (e) => Boolean(extraOf(e).tint), start: (e) => extra(e, "tint", "#c04848"), stop: (e) => extra(e, "tint", null), text: (e, o) => o.L("BUXA.Fx.X.Tint"), path: "extra.tint" },
  into: { at: "event", if: isStack, on: (e) => isStack(e) && e.counter.atMax === "turn", start: (e) => ({ ...e, counter: { ...e.counter, atMax: "turn", max: e.counter.max || 3 } }), stop: (e) => counter(e, "atMax", "ignore"), text: (e, o) => `${o.L("BUXA.Fx.Say.atMax")}: ${o.F("BUXA.Fx.Say.becomes", { name: e.counter.into?.uuid ? o.nameOf(e.counter.into.uuid) : "?", n: e.counter.into?.count ?? 1 })}${e.counter.consume !== false ? ` ${o.L("BUXA.Fx.Say.usesUp")}` : ""}`, path: "counter.into" },
  combat: { at: "end", on: (e) => endsOf(e).combat === true, start: (e) => ends(e, "combat", true), stop: (e) => ends(e, "combat", false), say: () => ({ ends: { combat: true } }), flat: true },
  down: { at: "end", on: (e) => endsOf(e).down === true, start: (e) => ends(e, "down", true), stop: (e) => ends(e, "down", false), say: () => ({ ends: { down: true } }), flat: true },
  rest: { at: "end", on: (e) => endsOf(e).rest !== "none", start: (e) => ends(e, "rest", "short"), stop: (e) => ends(e, "rest", "none"), say: (e) => ({ ends: { rest: endsOf(e).rest } }), path: "ends.rest" },
  hits: { at: "end", on: (e) => endsOf(e).hits > 0, start: (e) => ends(e, "hits", 1), stop: (e) => ends(e, "hits", 0), say: (e) => ({ ends: { hits: endsOf(e).hits } }), path: "ends.hits" },
  uses: { at: "end", on: (e) => endsOf(e).uses > 0, start: (e) => ends(e, "uses", 1), stop: (e) => ends(e, "uses", 0), say: (e) => ({ ends: { uses: endsOf(e).uses } }), path: "ends.uses" },
  minutes: { at: "end", on: (e) => endsOf(e).minutes > 0, start: (e) => ends(e, "minutes", 10), stop: (e) => ends(e, "minutes", 0), say: (e) => ({ ends: { minutes: endsOf(e).minutes } }), path: "ends.minutes" },
  save: { at: "end", on: (e) => Boolean(endsOf(e).save), start: (e) => ends(e, "save", { ability: "con", dc: 12, at: "end" }), stop: (e) => ends(e, "save", null), say: (e) => ({ ends: { save: endsOf(e).save } }), path: "ends.save" },
  guard: { at: "end", on: (e) => guardOf(e) > 0, start: (e) => ({ ...e, guard: 1 }), stop: (e) => ({ ...e, guard: 0 }), say: (e) => ({ guard: e.guard }), path: "guard" },
  spread: { at: "end", if: isStack, on: (e) => isStack(e) && Boolean(e.counter.spread), start: (e) => counter(e, "spread", { down: 1, range: 2 }), stop: (e) => counter(e, "spread", null), say: (e) => ({ counter: { spread: e.counter.spread } }), path: "counter.spread" }
};

/** Numbers and moments of a stack work only when it "does something"; adding one switches that on. */
const works = (e) => (isStack(e) && e.counter.does !== true ? counter(e, "does", true) : e);
const joined = (lines) => lines.flatMap((l, i) => [...(i ? [{ text: " · " }] : []), ...l.parts]);

/**
 * The lines an effect has, by moment. extraIds: options just added that have no value yet (a group without a name).
 * → { land: [{ id, kind, at, say: [parts], off, flat, key, path }], turn, while, event, end }
 */
export function lifeLines(e, o, extraIds = []) {
  const out = Object.fromEntries(MOMENTS.map((m) => [m, []]));
  const stack = isStack(e);
  const asleep = stack && e.counter.does !== true;
  for (const t of TRIGGERS) {
    const tr = e.triggers?.[t];
    (tr?.payloads ?? []).forEach((p, i) => {
      const at = t === "start" || t === "end" ? [{ text: ` ${o.L(`BUXA.Fx.Life.At.${t}`)}` }] : [];
      out[PAY_AT[t]].push({ id: `pay:${t}:${i}`, kind: "pay", say: [...payloadSay(p, t, stack, o), ...at], off: !tr.on || asleep, path: `triggers.${t}.payloads.${i}` });
    });
  }
  (e.modifiers ?? []).forEach((m, i) => out.while.push({ id: `mod:${i}`, kind: "mod", say: modifierSay(m, stack, o), off: asleep, path: `modifiers.${i}` }));
  (e.rules ?? []).forEach((r, i) => out[RULE_AT[r.when?.kind] ?? "event"].push({ id: `rule:${i}`, kind: "rule", say: describeRule(r, o), off: false, path: `rules.${i}` }));
  for (const [key, d] of Object.entries(ONE)) {
    const id = `one:${key}`;
    const on = d.on(e);
    if (!on && !(extraIds.includes(id) && (!d.if || d.if(e)))) continue;
    const say = !on ? [{ text: o.L(`BUXA.Fx.Life.One.${key}`) }] : d.text ? [{ text: d.text(e, o) }] : joined(describeExtras(d.say(e), o));
    out[d.at].push({ id, kind: "one", key, say, off: false, flat: d.flat === true, path: d.path ?? key });
  }
  for (const key of Object.keys(settingsFor("effect"))) {
    if (!e.plus?.[key]) continue;
    out[plusAt(key, e)].push({ id: `plus:${key}`, kind: "plus", key, say: joined(describeExtras({ plus: { [key]: e.plus[key] } }, o)), off: false, path: `plus.${key}` });
  }
  return out;
}
const plusAt = (key, e) => (key === "becomes" && e.plus?.becomes?.when === "max" ? "event" : PLUS_AT[key] ?? "while");

/**
 * What can still be added. → [{ id, at, label, group, words }]; ids are for lifeAdd. group: "" or a heading ("Combat").
 */
export function lifeAdds(e, o) {
  const { L } = o;
  const out = [];
  const add = (at, id, label, more = {}) => out.push({ at, id, label, group: "", words: "", ...more });
  const stack = isStack(e);
  const canRule = (e.rules ?? []).length < RULE_LIMITS.rules;
  const lastRule = stack ? "zero" : "expires";
  for (const [at, t, w] of [["land", "apply", "applied"], ["turn", "end", "turnEnd"], ["end", "remove", lastRule]]) {
    if ((e.triggers?.[t]?.payloads ?? []).length < EFFECT_LIMITS.payloads) for (const k of ["resource", "roll", "cleanse"]) add(at, `pay:${t}:${k}`, L(`BUXA.Fx.Life.Pay.${k}`), k === "resource" ? { words: o.resources.map((r) => r.label).join(" ") } : {});
    if (canRule) for (const k of ["give", "remove"]) add(at, `rule:${w}:${k}`, L(`BUXA.Fx.Life.Rule.${k}`));
  }
  if (canRule) for (const w of RULE_WHEN) if (!RULE_AT[w] && (stack || !STACK_WHEN.has(w))) add("event", `rule:${w}:`, L(`BUXA.Fx.Rule.WhenPick.${w}`));
  if (canRule && stack) add("event", "rule:atMax:detonate", L("BUXA.Fx.Life.Detonate"));
  for (const [key, d] of Object.entries(ONE)) if (!d.on(e) && (!d.if || d.if(e))) add(d.at, `one:${key}`, L(`BUXA.Fx.Life.One.${key}`), { words: (d.words?.(o) ?? []).map((x) => x.label).join(" ") });
  for (const key of Object.keys(settingsFor("effect"))) if (!e.plus?.[key]) add(PLUS_AT[key] ?? "while", `plus:${key}`, L(`BUXA.Plus.Name.${key}`));
  if ((e.modifiers ?? []).length < EFFECT_LIMITS.modifiers) {
    const num = (group, kind, key, field, label) => add("while", `mod:${kind}:${key}:${field}`, label, { group: L(`BUXA.Gives.Group.${group}`) });
    for (const a of o.attributes) for (const f of ["mod", "value"]) num("attributes", "attribute", a.key, f, `${a.label} ${L(`BUXA.Fx.Field.${f}`)}`);
    for (const k of STAT_KEYS) num("combat", "stat", k, "value", L(`BUXA.Gives.Stat.${k}`));
    for (const r of o.resources) num("resources", "resource", r.id, "value", `${r.label} ${L("BUXA.Gives.Sub.max").toLowerCase()}`);
    for (const c of o.cats ?? []) num("categories", "category", c.id, "damage", `${L("BUXA.Cat.ThingsIn")} ${c.name} · ${L("BUXA.Cat.Field.damage").toLowerCase()}`);
  }
  return out;
}

/** Add one line. newId: an id for a new rule. → { effect, open: line id } */
export function lifeAdd(e, id, { newId, resource = "hp" } = {}) {
  const [kind, a, b, c] = id.split(":");
  if (kind === "pay") {
    const tr = e.triggers[a];
    const p = b === "cleanse" ? { kind: "cleanse", tag: "", label: "" } : newPayload(b, resource);
    return { effect: works({ ...e, triggers: { ...e.triggers, [a]: { on: true, payloads: [...tr.payloads, p] } } }), open: `pay:${a}:${tr.payloads.length}` };
  }
  if (kind === "mod") {
    const target = { kind: a, key: b, field: c };
    return { effect: works({ ...e, modifiers: [...e.modifiers, { target, mode: "flat", value: harmful(e) ? -1 : 1 }] }), open: `mod:${e.modifiers.length}` };
  }
  if (kind === "rule") {
    const rules = e.rules ?? [];
    if (b === "detonate") return { effect: { ...e, rules: [...rules, detonateRule(newId, resource)] }, open: `rule:${rules.length}` };
    return { effect: { ...e, rules: [...rules, { ...newRule(newId, a), do: b ? [newAction(b, resource)] : [] }] }, open: `rule:${rules.length}` };
  }
  if (kind === "plus") return { effect: plusEdit(e, `plus.${a}.on`, true, "effect") ?? e, open: id };
  return { effect: ONE[a]?.start(e) ?? e, open: ONE[a]?.flat ? null : id };
}

/** Take one line out. → effect */
export function lifeDrop(e, id) {
  const [kind, a, b] = id.split(":");
  const without = (list, i) => list.filter((_, j) => j !== Number(i));
  if (kind === "pay") {
    const payloads = without(e.triggers[a].payloads, b);
    return { ...e, triggers: { ...e.triggers, [a]: { on: payloads.length > 0 && e.triggers[a].on, payloads } } };
  }
  if (kind === "mod") return { ...e, modifiers: without(e.modifiers, a) };
  if (kind === "rule") return { ...e, rules: without(e.rules, a) };
  if (kind === "plus") return plusEdit(e, `plus.${a}.on`, false, "effect") ?? e;
  return ONE[a]?.stop(e) ?? e;
}

/** Switch a sleeping line on: its moment, and a stack that so far only counted. */
export function lifeWake(e, id) {
  const [kind, t] = id.split(":");
  return works(kind === "pay" ? { ...e, triggers: { ...e.triggers, [t]: { ...e.triggers[t], on: true } } } : e);
}

/** Move a "each turn" line between the start and the end of the turn. → { effect, open } */
export function lifeMove(e, id, to) {
  const [, from, i] = id.split(":");
  if (from === to || e.triggers[to].payloads.length >= EFFECT_LIMITS.payloads) return { effect: e, open: id };
  const p = e.triggers[from].payloads[Number(i)];
  const next = lifeDrop(e, id);
  return { effect: { ...next, triggers: { ...next.triggers, [to]: { on: true, payloads: [...next.triggers[to].payloads, p] } } }, open: `pay:${to}:${next.triggers[to].payloads.length}` };
}

/** The line an error path belongs to ("effect.modifiers.0.value" → "mod:0"), or null (a basic setting). */
export function lineOfError(lines, path) {
  const at = path.replace(/^effect\./, "");
  const hit = Object.values(lines).flat().find((l) => at === l.path || at.startsWith(`${l.path}.`) || (l.path.startsWith(`${at}.`) && at.includes(".")));
  return hit?.id ?? null;
}
