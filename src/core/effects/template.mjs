import { RETIRED_STATS } from "../gives/retired.mjs";
/**
 * Effect templates (M5-5; spec effects R1, R5-R9, R12-R13, R21-R22, R35, R37, R44; design m5/EffectWindow).
 * An effect is an item of kind "effect" (items R62, effects R33); its template lives in rules.effect. Pure.
 *
 * effect = {
 *   mode: "timed" | "passive" | "permanent",
 *   turns: 1..100000, countAt: "start" | "end", turnRule: "own" | "every",      (timed only)
 *   stack: { rule: "refresh" | "stack" | "replace", max: 1..9999 },
 *   tickLabel: text ≤ 80,
 *   triggers: { apply, start, end, remove: { on: bool, payloads: [payload] } },
 *   modifiers: [{ target, mode: "flat" | "percent", value }], target = { kind: "attribute", key, field: "value" | "mod" }
 *              | { kind: "stat", key: STAT_KEYS, field: "value" } | { kind: "resource", key, field: "value" } (its max)
 *              (the same targets items give, core/gives/catalog; AC, speed, initiative, damage dealt/taken are flat only)
 *   discovery: "revealed" | "locked" | "hidden" | "gmOnly",
 *   mapTip?: false (resting the pointer on it, on the map, explains nothing),
 *   nature: "helpful" | "harmful"                (who may remove it: owner answer 2026-11-09; absent = helpful)
 *   kind: "effect" | "stack", counter              (board 68: a Stack is an effect with a counter, core/effects/stacks)
 * }
 * payloads and modifiers may carry scale ("once" | "times" | "dice" | "die" | "percent") and pct (stacks.mjs).
 * payload = { kind: "resource", op: "fill" | "drain", resource, amount: { mode: "flat" | "percent" | "dice", value }, label, dtype? }
 *         | { kind: "roll", formula, label } | { kind: "cleanse", tag, label }   (cleanse: every effect with that tag ends)
 * More options (ends, extra, tags, group, aura, resistable; counter decay/perSource/spread): core/effects/extras.
 */
import { STAT_KEYS, FLAT_ONLY, PERCENT_STAT } from "../gives/catalog.mjs";
import { isPlainObject, deepClone } from "../deep.mjs";
import { validateCounter, validateScale, isStack } from "./stacks.mjs";
import { validateRules, describeRule } from "./rules.mjs";
import { validateExtras, describeExtras, one, DAMAGE_TYPES } from "./extras.mjs";
import { isCategoryTarget, isRollModeTarget } from "../categories/categories.mjs";

export const EFFECT_MODES = Object.freeze(["timed", "passive", "permanent"]);
export const TRIGGERS = Object.freeze(["apply", "start", "end", "remove"]);
export const STACK_RULES = Object.freeze(["refresh", "stack", "replace"]);
export const EFFECT_LIMITS = Object.freeze({ turns: 100000, stacks: 9999, payloads: 12, modifiers: 20, label: 80 });
export const NATURES = Object.freeze(["helpful", "harmful"]);
const DISCOVERY = ["revealed", "locked", "hidden", "gmOnly"];
const DICE = /^\s*\d{0,3}d\d{1,4}(\s*[+-]\s*\d{1,4})?\s*$/i;

/** New-effect defaults (R44): timed, 1 turn, refresh, max 9,999, all triggers off, revealed. */
export function defaultEffect() {
  return {
    mode: "timed", turns: 1, countAt: "end", turnRule: "own",
    stack: { rule: "refresh", max: EFFECT_LIMITS.stacks },
    tickLabel: "",
    triggers: Object.fromEntries(TRIGGERS.map((t) => [t, { on: false, payloads: [] }])),
    modifiers: [],
    discovery: "revealed",
    nature: "helpful"
  };
}

export const newPayload = (kind, resource = "") => (kind === "roll"
  ? { kind: "roll", formula: "1d20", label: "" }
  : { kind: "resource", op: "drain", resource, amount: { mode: "dice", value: "1d4" }, label: "" });

const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isText = (v, max) => typeof v === "string" && v.length <= max;

/** Problems as "field: message" through err (the item rules validator); nothing is truncated. */
export function validateEffect(e, err, f = "effect") {
  if (!isPlainObject(e)) return err(f, "an effect");
  if (!EFFECT_MODES.includes(e.mode)) err(`${f}.mode`, "timed, passive or permanent");
  if (e.mode === "timed") {
    if (!isInt(e.turns, 1, EFFECT_LIMITS.turns)) err(`${f}.turns`, `1 to ${EFFECT_LIMITS.turns.toLocaleString("en")} turns`);
    if (!["start", "end"].includes(e.countAt)) err(`${f}.countAt`, "start or end");
    if (!["own", "every"].includes(e.turnRule)) err(`${f}.turnRule`, "own or every turn");
  }
  if (!isPlainObject(e.stack) || !STACK_RULES.includes(e.stack.rule)) err(`${f}.stack.rule`, "refresh, stack or replace");
  else if (!isInt(e.stack.max, 1, EFFECT_LIMITS.stacks)) err(`${f}.stack.max`, `1 to ${EFFECT_LIMITS.stacks}`);
  if (!isText(e.tickLabel ?? "", EFFECT_LIMITS.label)) err(`${f}.tickLabel`, `up to ${EFFECT_LIMITS.label} characters`);
  validateCounter(e, err, f);
  validateRules(e.rules, err, f);
  validateExtras(e, err, f);
  if (!DISCOVERY.includes(e.discovery)) err(`${f}.discovery`, "revealed, locked, hidden or GM only");
  if (e.mapTip !== undefined && typeof e.mapTip !== "boolean") err(`${f}.mapTip`, "on or off");
  if (e.nature !== undefined && !NATURES.includes(e.nature)) err(`${f}.nature`, "helpful or harmful");
  if (!isPlainObject(e.triggers)) err(`${f}.triggers`, "the four moments");
  else for (const t of TRIGGERS) {
    const tr = e.triggers[t];
    const tf = `${f}.triggers.${t}`;
    if (!isPlainObject(tr) || typeof tr.on !== "boolean" || !Array.isArray(tr.payloads)) { err(tf, "on/off and a list"); continue; }
    if (tr.payloads.length > EFFECT_LIMITS.payloads) err(`${tf}.payloads`, `up to ${EFFECT_LIMITS.payloads}`);
    tr.payloads.forEach((p, i) => {
      const pf = `${tf}.payloads.${i}`;
      if (!isText(p?.label ?? "", 40)) err(`${pf}.label`, "up to 40 characters");
      validateScale(p, err, pf);
      if (p?.kind === "roll") { if (!DICE.test(p.formula ?? "")) err(`${pf}.formula`, "dice like 1d20 or 2d6+1"); return; }
      if (p?.kind === "cleanse") { if (!(typeof p.tag === "string" && p.tag.trim() && p.tag.length <= 24)) err(`${pf}.tag`, "a tag"); return; }
      if (p?.kind !== "resource") return err(`${pf}.kind`, "resource change, dice roll or cleanse");
      if (p.dtype !== undefined && p.dtype !== null && !DAMAGE_TYPES.includes(p.dtype)) err(`${pf}.dtype`, "a damage type");
      if (!["fill", "drain"].includes(p.op)) err(`${pf}.op`, "fill or drain");
      if (typeof p.resource !== "string" || !p.resource) err(`${pf}.resource`, "pick a resource");
      const a = p.amount;
      if (!isPlainObject(a) || !["flat", "percent", "dice"].includes(a.mode)) err(`${pf}.amount`, "flat, % or dice");
      else if (a.mode === "dice" ? !DICE.test(String(a.value ?? "")) : !(typeof a.value === "number" && Number.isFinite(a.value) && a.value >= 0 && (a.mode === "flat" || a.value <= 100))) {
        err(`${pf}.amount.value`, a.mode === "dice" ? "dice like 1d4" : a.mode === "percent" ? "0 to 100 %" : "a number of at least 0");
      }
    });
  }
  if (!Array.isArray(e.modifiers) || e.modifiers.length > EFFECT_LIMITS.modifiers) err(`${f}.modifiers`, `up to ${EFFECT_LIMITS.modifiers}`);
  else e.modifiers.forEach((m, i) => {
    const mf = `${f}.modifiers.${i}`;
    if (!modTargetOk(m?.target)) err(`${mf}.target`, "pick what it changes");
    if (!["flat", "percent"].includes(m?.mode)) err(`${mf}.mode`, "flat or percent");
    else if (m.mode === "percent" && FLAT_ONLY.has(`${m.target?.kind}:${m.target?.key}`)) err(`${mf}.mode`, "a flat amount");
    if (!(typeof m?.value === "number" && Number.isFinite(m.value))) err(`${mf}.value`, "a number");
    validateScale(m, err, mf);
  });
}

/** Read an effect for use, with defaults for missing parts (never writes). */
export function effectOf(rules) {
  return rules?.kind === "effect" && isPlainObject(rules.effect) ? { ...defaultEffect(), ...deepClone(rules.effect) } : null;
}

/* A part may also carry its number alone (n) and what it changes (what): the effect sheet draws the number big. */
const amountText = (a) => (a.mode === "percent" ? `${a.value}%` : String(a.value));
function payloadParts(p, o) {
  if (p.kind === "roll") return [{ text: o.F("BUXA.Fx.Say.roll", { formula: p.formula }), tone: "strong" }, ...(p.label ? [{ text: ` (“${p.label}”)` }] : [])];
  if (p.kind === "cleanse") return [{ text: o.F("BUXA.Fx.X.Say.cleanse", { tag: p.tag || "?" }), tone: "heal" }];
  const tone = p.op === "fill" ? "heal" : "dmg";
  const typed = p.dtype ? [{ text: ` ${o.dtype?.(p.dtype) ?? p.dtype}` }] : [];
  return [{ text: o.F(`BUXA.Fx.Say.${p.op}`, { amount: amountText(p.amount), resource: o.resource(p.resource) }), tone, n: `${p.op === "fill" ? "+" : "−"}${amountText(p.amount)}`, what: o.resource(p.resource) }, ...typed, ...(p.label ? [{ text: ` (${p.label})` }] : [])];
}
function modTargetOk(t) {
  if (!isPlainObject(t) || typeof t.key !== "string" || !t.key) return false;
  if (t.kind === "attribute") return ["value", "mod"].includes(t.field);
  if (t.kind === "stat") return (STAT_KEYS.includes(t.key) || Object.hasOwn(RETIRED_STATS, t.key)) && t.field === "value";
  if (isCategoryTarget(t)) return true;
  return t.kind === "resource" && t.field === "value";
}
/** What a modifier changes, in words ("STR modifier", "Damage dealt", "Mana max"). */
export function modTargetLabel(t, o) {
  if (t.kind === "stat") return o.L(`BUXA.Gives.Stat.${t.key}`);
  if (isRollModeTarget(t)) return o.L(`BUXA.Cat.Mode.${t.field}`).replace("{name}", o.cat?.(t.key) ?? t.key);
  if (isCategoryTarget(t)) return `${o.L(t.kind === "against" ? "BUXA.Cat.Against" : "BUXA.Cat.ThingsIn")} ${o.cat?.(t.key) ?? t.key} · ${o.L(`BUXA.Cat.Field.${t.field}`).toLowerCase()}`;
  if (t.kind === "resource") return `${o.resource(t.key)} ${o.L("BUXA.Gives.Sub.max").toLowerCase()}`;
  return `${o.attribute(t.key)} ${o.field(t.field)}`;
}
function modifierParts(m, o) {
  const pct = m.mode === "percent" || PERCENT_STAT.has(`${m.target.kind}:${m.target.key}`);
  const v = `${m.value > 0 ? "+" : ""}${m.value}${pct ? "%" : ""}`;
  const what = modTargetLabel(m.target, o);
  return [{ text: `${v} ${what}`, n: v.replace("-", "−"), what, tone: m.value < 0 ? "debuff" : "buff" }];
}

/**
 * What an effect does, piece by piece (effect sheet, board 16). Same wording as the summary below.
 * → { triggers: [{ trigger, payloads: [parts] }], modifiers: [parts] }   parts = [{ text, tone? }]
 */
export function effectDoes(e, o) {
  return {
    triggers: TRIGGERS.filter((t) => e.triggers?.[t]?.on && e.triggers[t].payloads.length)
      .map((t) => ({ trigger: t, payloads: e.triggers[t].payloads.map((p) => payloadParts(p, o)) })),
    modifiers: (e.modifiers ?? []).map((m) => modifierParts(m, o))
  };
}

/** Its rules ("When… then…") and extras (conditions, shield, can't use, …), one line each. */
export const describeMore = (e, o) => [...(e.rules ?? []).map((r) => ({ parts: describeRule(r, o) })), ...describeExtras(e, o)];

/**
 * The live plain-language summary (board 8–11 right column). Pure; labels come from the caller.
 * Returns lines: [{ parts: [{ text, tone? }] }] with tone "dmg" | "heal" | "buff" | "debuff" | "strong".
 * o: { L(key), F(key, data), resource(key) → label, attribute(key) → label, field(f) → label }
 */
export function describeEffect(e, o) {
  const { L, F } = o;
  const lines = [];
  if (isStack(e)) return describeStack(e, o);
  const does = effectDoes(e, o);
  if (e.mode === "timed") {
    lines.push({ parts: [{ text: F(e.turnRule === "own" ? "BUXA.Fx.Say.timedOwn" : one("BUXA.Fx.Say.timedEvery", e.turns), { n: e.turns }), tone: "strong" }] });
  } else lines.push({ parts: [{ text: L(`BUXA.Fx.Say.${e.mode}`), tone: "strong" }] });
  for (const { trigger: t, payloads } of does.triggers) {
    const parts = [{ text: `${L(`BUXA.Fx.Say.when.${t}`)}: ` }];
    payloads.forEach((p, i) => { if (i) parts.push({ text: ", " }); parts.push(...p); });
    if ((t === "start" || t === "end") && e.tickLabel) parts.push({ text: ` · ${e.tickLabel}` });
    lines.push({ parts });
  }
  for (const m of does.modifiers) lines.push({ parts: [...m, { text: ` ${L("BUXA.Fx.Say.whileActive")}` }] });
  const s = e.stack ?? {};
  lines.push({ parts: [{ text: `${L("BUXA.Fx.Say.again")}: ` }, { text: F(`BUXA.Fx.Say.stack.${s.rule}`, { max: s.max }), tone: "strong" }] });
  const more = describeMore(e, o);
  if (lines.length === 2 && !(e.modifiers ?? []).length && !more.length) lines.splice(1, 0, { parts: [{ text: L("BUXA.Fx.Say.nothing") }] });
  return [...lines, ...more];
}

/** The summary of a Stack (board 68): the counter first, then what it does (when "Does something" is on). */
function describeStack(e, o) {
  const { L, F } = o;
  const c = e.counter ?? {};
  const lines = [];
  lines.push({ parts: [{ text: c.max > 0 ? F("BUXA.Fx.Say.stackUpTo", { max: c.max }) : L("BUXA.Fx.Say.stackNoMax"), tone: "strong" }] });
  const timed = e.mode === "timed" && c.timers !== "none";
  lines.push({ parts: [{ text: timed ? F(one(`BUXA.Fx.Say.timers.${c.timers}`, e.turns), { n: e.turns }) : L("BUXA.Fx.Say.timers.none") }] });
  if (timed && c.timers === "shared" && c.again !== "keep") lines.push({ parts: [{ text: L(`BUXA.Fx.Say.againStack.${c.again}`) }] });
  if (c.atMax === "turn" && c.into?.uuid) lines.push({ parts: [{ text: `${L("BUXA.Fx.Say.atMax")}: ` }, { text: F("BUXA.Fx.Say.becomes", { name: o.nameOf?.(c.into.uuid) ?? "?", n: c.into.count }), tone: "strong" }, ...(c.consume !== false ? [{ text: ` ${L("BUXA.Fx.Say.usesUp")}` }] : [])] });
  else if (c.atMax === "refresh" && timed) lines.push({ parts: [{ text: `${L("BUXA.Fx.Say.atMax")}: ` }, { text: L("BUXA.Fx.Say.restarts") }] });
  // Rules work whether or not the stack "does something" by itself (board 68: Rage is a counter with rules).
  for (const r of e.rules ?? []) lines.push({ parts: describeRule(r, o) });
  const extras = describeExtras(e, o);
  if (c.does !== true) { if (!(e.rules ?? []).length && !extras.length) lines.push({ parts: [{ text: L("BUXA.Fx.Say.onlyCounts") }] }); return [...lines, ...extras]; }
  const does = effectDoes(e, o);
  for (const { trigger: t, payloads } of does.triggers) {
    const parts = [{ text: `${L(`BUXA.Fx.Say.when.${t}`)}: ` }];
    const raw = e.triggers[t].payloads;
    payloads.forEach((p, i) => { if (i) parts.push({ text: ", " }); parts.push(...p, ...scaleParts(raw[i], t, o)); });
    lines.push({ parts });
  }
  (e.modifiers ?? []).forEach((m, i) => lines.push({ parts: [...does.modifiers[i], ...scaleParts(m, null, o), { text: ` ${L("BUXA.Fx.Say.whileActive")}` }] }));
  if (!does.triggers.length && !(e.modifiers ?? []).length && !extras.length) lines.push({ parts: [{ text: L("BUXA.Fx.Say.nothing") }] });
  return [...lines, ...extras];
}

/** One payload or modifier in words, with how it grows on a stack (the effect editor's lines). → parts */
export const payloadSay = (p, trigger, stack, o) => [...payloadParts(p, o), ...(stack && p.kind !== "cleanse" ? scaleParts(p, trigger, o) : [])];
export const modifierSay = (m, stack, o) => [...modifierParts(m, o), ...(stack ? scaleParts(m, null, o) : [])];

/** " per stack" / " (+1 die each)" after a payload or modifier. */
function scaleParts(p, trigger, o) {
  const legacy = p?.scale === undefined && (trigger === "start" || trigger === "end" || trigger === null);
  const scale = p?.scale ?? (legacy ? "times" : "once");
  if (scale === "once") return [];
  return [{ text: ` ${o.F(`BUXA.Fx.Say.scale.${scale}`, { pct: p.pct ?? 0 })}`, tone: "strong" }];
}
