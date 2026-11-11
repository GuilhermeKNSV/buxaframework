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
 *   modifiers: [{ target: { kind: "attribute", key, field: "value" | "mod" }, mode: "flat" | "percent", value }],
 *   discovery: "revealed" | "locked" | "hidden" | "gmOnly",
 *   nature: "helpful" | "harmful"                (who may remove it: owner answer 2026-11-09; absent = helpful)
 * }
 * payload = { kind: "resource", op: "fill" | "drain", resource, amount: { mode: "flat" | "percent" | "dice", value }, label }
 *         | { kind: "roll", formula, label }
 */
import { isPlainObject, deepClone } from "../deep.mjs";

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
  if (!DISCOVERY.includes(e.discovery)) err(`${f}.discovery`, "revealed, locked, hidden or GM only");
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
      if (p?.kind === "roll") { if (!DICE.test(p.formula ?? "")) err(`${pf}.formula`, "dice like 1d20 or 2d6+1"); return; }
      if (p?.kind !== "resource") return err(`${pf}.kind`, "resource change or dice roll");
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
    if (!isPlainObject(m?.target) || m.target.kind !== "attribute" || typeof m.target.key !== "string" || !m.target.key || !["value", "mod"].includes(m.target.field)) err(`${mf}.target`, "pick what it changes");
    if (!["flat", "percent"].includes(m?.mode)) err(`${mf}.mode`, "flat or percent");
    if (!(typeof m?.value === "number" && Number.isFinite(m.value))) err(`${mf}.value`, "a number");
  });
}

/** Read an effect for use, with defaults for missing parts (never writes). */
export function effectOf(rules) {
  return rules?.kind === "effect" && isPlainObject(rules.effect) ? { ...defaultEffect(), ...deepClone(rules.effect) } : null;
}

/**
 * The live plain-language summary (board 8–11 right column). Pure; labels come from the caller.
 * Returns lines: [{ parts: [{ text, tone? }] }] with tone "dmg" | "heal" | "buff" | "strong".
 * o: { L(key), F(key, data), resource(key) → label, attribute(key) → label, field(f) → label }
 */
export function describeEffect(e, o) {
  const { L, F } = o;
  const lines = [];
  const amount = (a) => (a.mode === "dice" ? String(a.value) : a.mode === "percent" ? `${a.value}%` : String(a.value));
  const payloadParts = (p) => {
    if (p.kind === "roll") return [{ text: F("BUXA.Fx.Say.roll", { formula: p.formula }), tone: "strong" }, ...(p.label ? [{ text: ` (“${p.label}”)` }] : [])];
    const tone = p.op === "fill" ? "heal" : "dmg";
    return [{ text: F(`BUXA.Fx.Say.${p.op}`, { amount: amount(p.amount), resource: o.resource(p.resource) }), tone }, ...(p.label ? [{ text: ` (${p.label})` }] : [])];
  };
  if (e.mode === "timed") {
    lines.push({ parts: [{ text: F(e.turnRule === "own" ? "BUXA.Fx.Say.timedOwn" : "BUXA.Fx.Say.timedEvery", { n: e.turns }), tone: "strong" }] });
  } else lines.push({ parts: [{ text: L(`BUXA.Fx.Say.${e.mode}`), tone: "strong" }] });
  for (const t of TRIGGERS) {
    const tr = e.triggers?.[t];
    if (!tr?.on || !tr.payloads.length) continue;
    const parts = [{ text: `${L(`BUXA.Fx.Say.when.${t}`)}: ` }];
    tr.payloads.forEach((p, i) => { if (i) parts.push({ text: ", " }); parts.push(...payloadParts(p)); });
    if ((t === "start" || t === "end") && e.tickLabel) parts.push({ text: ` · ${e.tickLabel}` });
    lines.push({ parts });
  }
  for (const m of e.modifiers ?? []) {
    const v = m.mode === "percent" ? `${m.value > 0 ? "+" : ""}${m.value}%` : `${m.value > 0 ? "+" : ""}${m.value}`;
    lines.push({ parts: [{ text: `${v} ${o.attribute(m.target.key)} ${o.field(m.target.field)}`, tone: "buff" }, { text: ` ${L("BUXA.Fx.Say.whileActive")}` }] });
  }
  const s = e.stack ?? {};
  lines.push({ parts: [{ text: `${L("BUXA.Fx.Say.again")}: ` }, { text: F(`BUXA.Fx.Say.stack.${s.rule}`, { max: s.max }), tone: "strong" }] });
  if (lines.length === 2 && !(e.modifiers ?? []).length) lines.splice(1, 0, { parts: [{ text: L("BUXA.Fx.Say.nothing") }] });
  return lines;
}
