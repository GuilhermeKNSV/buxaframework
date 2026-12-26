import { isPlainObject, deepClone } from "../deep.mjs";
import { defaultItemRules, ITEM_RULES_VERSION } from "../items/rules.mjs";
import { newDice, newIncrease } from "../items/rows.mjs";
import { newGroup } from "../items/groups.mjs";
import { newRow } from "../items/stack-rows.mjs";
import { newEvolution, newQuest } from "../items/evolutions.mjs";
import { defaultLimits } from "../items/limits.mjs";
import { newRoleplayImage } from "../items/roleplay.mjs";
import { defaultForm } from "../forms/forms.mjs";
import { newDnaGrant } from "../dna/grants.mjs";
import { defaultEffect, newPayload, TRIGGERS } from "../effects/template.mjs";
import { defaultCounter } from "../effects/stacks.mjs";
import { defaultEnds, defaultExtra } from "../effects/extras.mjs";
import { defaultCompartment } from "../storage/storage.mjs";
import { defaultOpening } from "../storage/opening.mjs";
import { newSummonRule } from "../summons/summon.mjs";
import { blockDefaults } from "../options/plus.mjs";
import { settingsFor } from "../options/schema.mjs";
import { targetOf } from "../gives/catalog.mjs";

/**
 * Turns the short rules an AI (or a person) writes into complete Buxa rules (AI Bridge, owner 2026-12-24). Pure.
 * Only what is missing is filled in, from the same factories the Configure window uses; nothing written is changed,
 * and nothing is judged here: validateItemRules still says what is wrong.
 * Short forms: dice "2d6+3" · target "attribute:str:value" · shape "2x3" · description "text" · requirement 5 ·
 * attached / things / moves as just the uuid · an effect moment as just its list of actions.
 */
const rows = (list) => (Array.isArray(list) ? list : []);
const target = (t) => (typeof t === "string" ? targetOf(t) ?? t : isPlainObject(t) && t.kind && t.key && !t.field ? { ...t, field: "value" } : t);

/** Every row gets an id of its own: the one written, else prefix + position (never one that is already used). */
export function fillRows(list, prefix, make = (_r, id) => ({ id })) {
  if (!Array.isArray(list)) return list;
  const used = new Set(list.map((r) => r?.id).filter(Boolean));
  let n = 0;
  const next = () => { do n += 1; while (used.has(`${prefix}${n}`)); used.add(`${prefix}${n}`); return `${prefix}${n}`; };
  return list.map((r) => {
    if (!isPlainObject(r)) return r;
    const id = r.id || next();
    return { ...make(r, id), ...r, id };
  });
}

const DICE_TEXT = /^\s*(\d{0,3})d(\d{1,4})\s*(?:([+-])\s*(\d{1,5}))?\s*$/i;
/** "2d6+3" → { count: 2, faces: 6, bonus: 3 }, or null. */
export function readDiceText(text) {
  const m = DICE_TEXT.exec(String(text ?? ""));
  return m ? { count: Number(m[1] || 1), faces: Number(m[2]), bonus: m[4] ? Number(m[4]) * (m[3] === "-" ? -1 : 1) : 0 } : null;
}

/** "2x3" (wide × tall) → its cells; a list of cells stays as written. */
export function readShape(shape) {
  const m = /^\s*(\d{1,2})\s*[x×]\s*(\d{1,2})\s*$/i.exec(typeof shape === "string" ? shape : "");
  if (!m) return shape;
  const out = [];
  for (let y = 0; y < Number(m[2]); y++) for (let x = 0; x < Number(m[1]); x++) out.push([x, y]);
  return out;
}

function diceRow(r) {
  const row = typeof r === "string" ? { roll: r } : { ...r };
  const read = readDiceText(row.roll);
  if (read) { delete row.roll; return { ...read, ...row }; }
  // Dice nobody can read are said, never swapped for others.
  if (typeof row.roll === "string") { row.count = `"${row.roll.slice(0, 40)}"`; delete row.roll; }
  return row;
}
const LABEL = { damage: "Damage", healing: "Healing", check: "Test", other: "Roll" };
const bonusRow = (r) => (isPlainObject(r) ? { mode: "flat", ...r, target: target(r.target) } : r);

function completeUses(u) {
  if (Number.isInteger(u)) return { max: u, onExhaust: "disable" };
  if (!isPlainObject(u)) return u;
  const out = { max: 1, onExhaust: "disable", ...u };
  for (const k of ["gains", "drains"]) if (out[k]) out[k] = fillRows(out[k], k[0]);
  const t = out.recharge?.turns;
  if (Number.isInteger(t)) out.recharge = { ...out.recharge, turns: { every: t, rule: "own" } };
  else if (isPlainObject(t)) out.recharge = { ...out.recharge, turns: { rule: "own", ...t } };
  return out;
}

const payload = (p) => {
  if (!isPlainObject(p)) return p;
  const kind = p.kind ?? (p.formula ? "roll" : p.tag ? "cleanse" : "resource");
  if (kind === "cleanse") return { label: "", ...p, kind };
  const out = { ...newPayload(kind), ...p, kind };
  if (kind === "resource" && !isPlainObject(p.amount) && p.amount !== undefined) {
    out.amount = typeof p.amount === "number" ? { mode: "flat", value: p.amount } : { mode: "dice", value: String(p.amount) };
  }
  return out;
};

/** The effect part of an effect item (rules.effect). */
export function completeEffect(e) {
  if (!isPlainObject(e)) return e;
  const d = defaultEffect();
  const out = { ...d, ...e, stack: { ...d.stack, ...(isPlainObject(e.stack) ? e.stack : {}) }, triggers: { ...d.triggers } };
  for (const t of TRIGGERS) {
    const given = e.triggers?.[t];
    const list = Array.isArray(given) ? given : rows(given?.payloads);
    out.triggers[t] = { ...(isPlainObject(given) ? given : {}), on: isPlainObject(given) && typeof given.on === "boolean" ? given.on : list.length > 0, payloads: list.map(payload) };
  }
  out.modifiers = Array.isArray(e.modifiers) ? e.modifiers.map(bonusRow) : d.modifiers;
  if (e.kind === "stack") {
    // A stack only counts until "Does something" is on: what was written for it to do would sleep in silence.
    const acts = out.modifiers.length > 0 || TRIGGERS.some((t) => out.triggers[t].on);
    out.counter = { ...defaultCounter(), does: acts, ...(isPlainObject(e.counter) ? e.counter : {}) };
  }
  if (e.rules) out.rules = fillRows(e.rules, "r").map((r) => (isPlainObject(r) ? { ...r, do: rows(r.do).map((a) => (isPlainObject(a) && (a.kind ?? "resource") === "resource" ? payload(a) : a)) } : r));
  if (e.ends) out.ends = { ...defaultEnds(), ...e.ends };
  if (e.extra) out.extra = { ...defaultExtra(), ...e.extra };
  if (e.plus) out.plus = completePlus(e.plus, "effect");
  return out;
}

/** Special rules: each one complete, its bonuses and lists too. */
export function completePlus(plus, kind) {
  if (!isPlainObject(plus)) return plus;
  const table = settingsFor(kind);
  const fill = (fields, block) => {
    const out = { ...blockDefaults(fields), ...block };
    for (const [k, f] of Object.entries(fields)) {
      if (f.t === "bonuses") out[k] = Array.isArray(out[k]) ? out[k].map(bonusRow) : out[k];
      if (f.t === "list" && Array.isArray(out[k])) out[k] = out[k].map((r) => (isPlainObject(r) ? fill(f.fields, r) : r));
    }
    return out;
  };
  return Object.fromEntries(Object.entries(plus).map(([id, b]) => [id, table[id] && (isPlainObject(b) || b === true) ? fill(table[id], b === true ? {} : b) : b]));
}

function completeStorage(s) {
  if (!isPlainObject(s)) return s;
  const list = fillRows(s.compartments, "c", (r, id) => {
    const cols = Number.isInteger(r.cols) ? r.cols : 4;
    const high = Number.isInteger(r.rows) ? r.rows : 2;
    return defaultCompartment(id, "", Math.min(12, Math.max(1, cols)), Math.min(12, Math.max(1, high)));
  });
  return { ...s, compartments: list ?? [defaultCompartment("main")], ...(isPlainObject(s.opening) ? { opening: { ...defaultOpening(), ...s.opening } } : {}) };
}

const asUuid = (v, more = {}) => (typeof v === "string" ? { uuid: v, ...more } : v);

/**
 * Complete rules for one item, skill, effect, DNA or form.
 * kind: "item" | "magic" | "passive" | "branch" | "form" | "effect" | "dna" · seed: a short text of its own (stack key)
 */
export function completeRules(kind, given, { seed = "stack" } = {}) {
  const g = isPlainObject(given) ? deepClone(given) : {};
  const r = { ...defaultItemRules(), ...g, kind: kind ?? g.kind ?? "item", schemaVersion: ITEM_RULES_VERSION };
  const has = (k) => g[k] !== undefined && g[k] !== null;
  if (Number.isInteger(g.requirement)) r.requirement = g.requirement > 0 ? { level: g.requirement } : null;
  if (typeof g.description === "string") r.description = { mode: "standard", text: g.description };
  else if (isPlainObject(g.description)) {
    r.description = { mode: g.description.pieces?.length ? "modular" : "standard", ...g.description };
    if (g.description.pieces) r.description.pieces = fillRows(g.description.pieces, "p", () => ({ text: "", discovery: "revealed", join: "space" }));
  }
  r.dice = Array.isArray(g.dice) ? fillRows(g.dice.map(diceRow), "d", (row, id) => ({ ...newDice(id), label: LABEL[row.purpose ?? "damage"] ?? "Damage" })) : r.dice;
  r.increases = Array.isArray(g.increases) ? fillRows(g.increases.map(bonusRow), "b", (_x, id) => newIncrease(id, "str")) : r.increases;
  r.effects = Array.isArray(g.effects) ? fillRows(g.effects.map((e) => (typeof e === "string" ? { text: e } : e)), "s", () => ({ text: "", discovery: "revealed" })) : r.effects;
  if (has("attached")) r.attached = fillRows(rows(g.attached).map((a) => asUuid(a)), "a", (_x, id) => ({ id, uuid: "", when: "use", target: "self" }));
  if (has("groups")) {
    r.groups = fillRows(g.groups, "g", (_x, id) => newGroup(id)).map((x) => (!isPlainObject(x) ? x : { ...x,
      triggers: fillRows(x.triggers, "t", () => ({ on: "max", basis: "raw", do: [] })),
      ...(x.apply ? { apply: { count: 1, ...x.apply } } : {}),
      ...(x.flows ? { flows: fillRows(x.flows, "f") } : {}), ...(x.more ? { more: fillRows(x.more, "m") } : {}),
      then: rows(x.then).map((t) => (typeof t === "string" ? { group: t, when: "wins", lasts: "turn" } : { when: "wins", lasts: "turn", ...t }))
    }));
  }
  if (has("stacks")) r.stacks = fillRows(g.stacks, "k", (x, id) => newRow(id, x.kind));
  if (has("things")) r.things = fillRows(rows(g.things).map((t) => asUuid(t, { kind: "item" })), "h", (x) => ({ kind: x.resource ? "resource" : "item", activation: "equipped" }));
  if (has("dnaGrants")) r.dnaGrants = fillRows(rows(g.dnaGrants).map((x) => (typeof x === "string" ? { dna: x } : x)), "n", (_x, id) => newDnaGrant(id));
  if (has("evolutions")) {
    r.evolutions = fillRows(g.evolutions, "e", (_x, id) => newEvolution(id)).map((e) => (isPlainObject(e)
      ? { ...e, needs: { mode: "all", n: 1, ...(e.needs ?? {}) }, quests: fillRows(e.quests, "q", (q, id) => newQuest(id, q.type ?? "counter")) } : e));
  }
  if (has("decorations")) r.decorations = fillRows(g.decorations, "o", () => ({ kind: "divider", place: "beforeDescription" }));
  if (has("uses")) r.uses = completeUses(g.uses);
  if (has("limits")) r.limits = { ...defaultLimits(), ...g.limits };
  if (has("equip")) r.equip = { enabled: true, any: false, ...(Array.isArray(g.equip) ? { types: g.equip } : g.equip === "any" ? { any: true } : typeof g.equip === "string" ? { types: [g.equip] } : g.equip) };
  if (has("equip") && !r.equip.types) r.equip.types = [];
  if (has("grants")) r.grants = { cells: 0, unlocks: [], ...g.grants };
  if (has("stack")) r.stack = { key: `stack-${String(seed).replace(/[^A-Za-z0-9_-]+/g, "-").slice(0, 56)}`, max: 99, ...(Number.isInteger(g.stack) ? { max: g.stack } : g.stack) };
  if (has("shape")) r.shape = readShape(g.shape);
  if (has("storage")) r.storage = completeStorage(g.storage);
  if (has("learn")) r.learn = { consume: true, ...asUuid(g.learn) };
  if (has("summon")) { const d = newSummonRule(); r.summon = { ...d, ...asUuid(g.summon), ends: { ...d.ends, ...(g.summon.ends ?? {}) } }; }
  if (g.roleplay?.image) r.roleplay = { ...g.roleplay, image: { ...newRoleplayImage(), ...asUuidSrc(g.roleplay.image) } };
  if (has("plus")) r.plus = completePlus(g.plus, r.kind);
  if (r.kind === "form") r.form = { ...defaultForm(), ...(g.form ?? {}), look: { ...(g.form?.look ?? {}) } };
  if (r.kind === "dna") r.dna = { fields: [], ...(g.dna ?? {}) };
  if (r.kind === "effect") r.effect = completeEffect(g.effect ?? {});
  for (const k of ["groups", "attached", "stacks", "things", "dnaGrants", "evolutions", "decorations", "limits", "equip", "grants", "shape", "storage", "learn", "summon", "plus", "roleplay", "description", "stack"]) if (r[k] === null) delete r[k];
  return r;
}
const asUuidSrc = (v) => (typeof v === "string" ? { src: v } : v);
