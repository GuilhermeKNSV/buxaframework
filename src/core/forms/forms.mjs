import { isPlainObject } from "../deep.mjs";
import { tagsOf } from "../categories/categories.mjs";

/**
 * Forms (board 95 A, owner 2026-11-29). Pure.
 * A form is a skill of kind "form" that switches a state on (transformation, stance, mode). While it is on, its own
 * Bonuses / Stacks / Effects (while equipped) / DNA grants ("while the form is on") count; when it ends every one of
 * them stops, its look goes back, the skills it lent go, and its "after it ends" effects land on the character.
 *
 * rules.form = {
 *   lasts: "ended" | "turns", turns: 1..99,                   (counted at the end of the character's own turns)
 *   upkeep: { resource, amount } | null,                       (paid at the start of each own turn; can't pay → ends)
 *   below: { resource, pct } | null,                           (ends when that resource drops below pct % of its max)
 *   fight: bool, locked: bool,                                 (ends when the fight ends; the player can't end it early)
 *   stacks: bool,                                              (false: starting it ends the other forms; true: stays)
 *   look: { token, art, anim },                                (empty = the character's look stays)
 *   on: [uuid] (skills lent while on), off: [uuid] (items / skills that can't be used), offCats: [catId],
 *   after: [uuid] (effects that land on the character when it ends)
 * }
 * Actor flag (flags.buxaframework.forms): { schemaVersion, active: [{ id, left, lent: [itemId] }], base: { token, art } | null }
 *   id: the form's item id on the actor · left: turns left (null = until ended) · base: the look before any form changed it.
 */
export const FORM_KIND = "form";
export const FORMS_VERSION = 1;
export const FORM_LASTS = Object.freeze(["ended", "turns"]);
export const FORM_LIMITS = Object.freeze({ turns: 99, list: 12, amount: 999999 });
const ID = /^[A-Za-z0-9]{1,40}$/;
const okUuid = (v) => typeof v === "string" && v.length > 0 && v.length <= 300;
const okPath = (v) => v === undefined || v === "" || (typeof v === "string" && v.length <= 500);

export const isFormKind = (kind) => kind === FORM_KIND;
export const defaultForm = () => ({ lasts: "ended", turns: 3, upkeep: null, below: null, fight: false, locked: false, stacks: false, look: {}, on: [], off: [], offCats: [], after: [] });
/** The form part of a form's rules, always complete. */
export const formOf = (rules) => ({ ...defaultForm(), ...(isPlainObject(rules?.form) ? rules.form : {}) });

/** Checks rules.form. err(field, message). */
export function validateForm(rules, err) {
  if (!isFormKind(rules.kind)) return;
  const f = rules.form;
  if (f === undefined || f === null) return;
  if (!isPlainObject(f)) return err("form", "the form's settings");
  if (!FORM_LASTS.includes(f.lasts)) err("form.lasts", "until ended or some turns");
  if (f.lasts === "turns" && !(Number.isInteger(f.turns) && f.turns >= 1 && f.turns <= FORM_LIMITS.turns)) err("form.turns", `1 to ${FORM_LIMITS.turns} turns`);
  if (f.upkeep) {
    if (!(typeof f.upkeep.resource === "string" && f.upkeep.resource)) err("form.upkeep.resource", "pick a resource");
    if (!(Number.isInteger(f.upkeep.amount) && f.upkeep.amount >= 1 && f.upkeep.amount <= FORM_LIMITS.amount)) err("form.upkeep.amount", "1 or more");
  }
  if (f.below) {
    if (!(typeof f.below.resource === "string" && f.below.resource)) err("form.below.resource", "pick a resource");
    if (!(Number.isInteger(f.below.pct) && f.below.pct >= 1 && f.below.pct <= 100)) err("form.below.pct", "1 to 100 %");
  }
  for (const k of ["stacks", "fight", "locked"]) if (f[k] !== undefined && typeof f[k] !== "boolean") err(`form.${k}`, "on or off");
  if (f.look !== undefined && !(isPlainObject(f.look) && okPath(f.look.token) && okPath(f.look.art))) err("form.look", "pictures");
  for (const k of ["on", "off", "after"]) {
    const l = f[k];
    if (l === undefined) continue;
    if (!Array.isArray(l) || l.length > FORM_LIMITS.list || l.some((u) => !okUuid(u))) err(`form.${k}`, `up to ${FORM_LIMITS.list}, each one dropped`);
    else if (new Set(l).size !== l.length) err(`form.${k}`, "one is listed twice");
  }
  if (f.offCats !== undefined && (!Array.isArray(f.offCats) || f.offCats.some((c) => typeof c !== "string"))) err("form.offCats", "pick categories");
}

/** The actor flag, read safely (unknown or broken data reads as no form on). */
export function readForms(flag) {
  const empty = { schemaVersion: FORMS_VERSION, active: [], base: null };
  if (!isPlainObject(flag) || flag.schemaVersion !== FORMS_VERSION) return empty;
  const seen = new Set();
  const active = (Array.isArray(flag.active) ? flag.active : []).filter((a) => isPlainObject(a) && ID.test(a.id ?? "") && !seen.has(a.id) && seen.add(a.id)).map((a) => ({
    // 0 stays 0 (a timed form whose end did not land yet), never null: it must not read as "until ended".
    id: a.id, left: Number.isInteger(a.left) && a.left >= 0 ? a.left : null, lent: Array.isArray(a.lent) ? a.lent.filter((x) => typeof x === "string") : []
  }));
  const b = flag.base;
  const base = isPlainObject(b) ? { token: typeof b.token === "string" ? b.token : "", art: typeof b.art === "string" ? b.art : "" } : null;
  return { schemaVersion: FORMS_VERSION, active, base };
}

export const activeFormIds = (state) => new Set(state.active.map((a) => a.id));
export const isOn = (state, id) => state.active.some((a) => a.id === id);
const hasLook = (f) => Boolean(f.look?.token || f.look?.art);

/**
 * Start a form. rulesOf(id) → the rules of an item on the actor. current: { token, art } (the look now).
 * → { state, replaced: [id] (forms it ends first), paint: look | null }
 */
export function startPlan(state, id, rules, { rulesOf, current }) {
  const f = formOf(rules);
  const replaced = f.stacks ? [] : state.active.filter((a) => a.id !== id && !formOf(rulesOf(a.id)).stacks).map((a) => a.id);
  const kept = state.active.filter((a) => a.id !== id && !replaced.includes(a.id));
  const entry = { id, left: f.lasts === "turns" ? f.turns : null, lent: [] };
  const anyLook = kept.some((a) => hasLook(formOf(rulesOf(a.id))));
  const base = state.base ?? (hasLook(f) && !anyLook ? { token: current?.token ?? "", art: current?.art ?? "" } : null);
  return { state: { ...state, active: [...kept, entry], base }, replaced, paint: hasLook(f) ? { ...f.look } : null };
}

/** What the character looks like with these forms on: each picture from the newest form that has one, else the first look. */
function lookOf(active, base, rulesOf) {
  const pick = (key) => [...active].reverse().map((a) => formOf(rulesOf(a.id)).look?.[key]).find(Boolean) ?? base?.[key] ?? "";
  return { token: pick("token"), art: pick("art") };
}
const topLook = (active, rulesOf) => [...active].reverse().map((a) => formOf(rulesOf(a.id))).find(hasLook)?.look ?? null;

/**
 * End a form. → { state, paint: look | null (the pictures that change now), lent }. The token and the portrait go back
 * on their own: a form still on keeps only the picture it sets itself. Base is cleared when no form has a look any more.
 */
export function endPlan(state, id, { rulesOf }) {
  const was = state.active.find((a) => a.id === id);
  if (!was) return { state, paint: null, lent: [] };
  const active = state.active.filter((a) => a.id !== id);
  const now = lookOf(state.active, state.base, rulesOf);
  const then = lookOf(active, state.base, rulesOf);
  const top = topLook(active, rulesOf);
  const token = then.token !== now.token ? then.token : "";
  const art = then.art !== now.art ? then.art : "";
  // The last form with a look: the first look comes back whole.
  const paint = !top ? (state.base ? then : null) : token || art ? { token, art, ...(top.anim ? { anim: top.anim } : {}) } : null;
  return { state: { ...state, active, base: top ? state.base : null }, paint, lent: was.lent };
}

/**
 * Forms whose item is gone (deleted while on). Their rules are gone too, so the look is put back from what is left:
 * the remaining forms' pictures, else the look from before any form. → { state, paint, lent (skills to take back) }
 */
export function lostPlan(state, lost, { rulesOf }) {
  const active = state.active.filter((a) => !lost.includes(a.id));
  const lent = state.active.filter((a) => lost.includes(a.id)).flatMap((a) => a.lent);
  const top = topLook(active, rulesOf);
  const look = lookOf(active, state.base, rulesOf);
  const paint = look.token || look.art ? { ...look, ...(top?.anim ? { anim: top.anim } : {}) } : null;
  return { state: { ...state, active, base: top ? state.base : null }, paint, lent };
}

/** Records the skills a form lent (to take back when it ends). */
export const withLent = (state, id, lent) => ({ ...state, active: state.active.map((a) => (a.id === id ? { ...a, lent: [...a.lent, ...lent] } : a)) });

/** The end of one of the character's turns: timed forms count down. → { state, ended: [id] } */
export function tickEnd(state) {
  const ended = [];
  const active = state.active.map((a) => {
    if (a.left === null) return a;
    const left = a.left - 1;
    if (left <= 0) ended.push(a.id);
    return { ...a, left: Math.max(0, left) };
  });
  return { state: { ...state, active }, ended };
}

/**
 * The start of one of the character's turns: what each form costs to keep up, and which forms end on a condition.
 * resource(id) → { value, max } | null → { pay: [{ id, resource, amount }], ended: [{ id, reason }] }
 * A form whose keep-up cost cannot be paid ends (nothing is taken).
 */
export function upkeepPlan(state, { rulesOf, resource }) {
  const pay = [];
  const ended = [];
  const spent = new Map();
  for (const a of state.active) {
    const f = formOf(rulesOf(a.id));
    if (f.below && belowLimit(f.below, resource)) { ended.push({ id: a.id, reason: "below" }); continue; }
    if (!f.upkeep) continue;
    const r = resource(f.upkeep.resource);
    const left = (r?.value ?? 0) - (spent.get(f.upkeep.resource) ?? 0);
    if (left < f.upkeep.amount) { ended.push({ id: a.id, reason: "upkeep" }); continue; }
    spent.set(f.upkeep.resource, (spent.get(f.upkeep.resource) ?? 0) + f.upkeep.amount);
    pay.push({ id: a.id, resource: f.upkeep.resource, amount: f.upkeep.amount });
  }
  return { pay, ended };
}

/** Forms that end now on their "below" condition (checked whenever the character's resources change). */
export function belowEnded(state, { rulesOf, resource }) {
  return state.active.filter((a) => { const f = formOf(rulesOf(a.id)); return f.below && belowLimit(f.below, resource); }).map((a) => a.id);
}
function belowLimit(below, resource) {
  const r = resource(below.resource);
  if (!r || !(r.max > 0)) return false;
  return (r.value / r.max) * 100 < below.pct;
}

/**
 * Whether an active form stops this item or skill from being used. itemRules: its rules · origin: its world uuid.
 * → the blocking form's id | null
 */
export function blockedBy(state, { rulesOf, itemId, itemRules, origin }) {
  const tags = tagsOf(itemRules);
  for (const a of state.active) {
    if (a.id === itemId) continue;
    const f = formOf(rulesOf(a.id));
    if ((origin && f.off.includes(origin)) || f.offCats.some((c) => tags.includes(c))) return a.id;
  }
  return null;
}

/** The categories the character counts as while its forms are on (for "against" bonuses). */
export const formTags = (state, rulesOf) => [...new Set(state.active.flatMap((a) => tagsOf(rulesOf(a.id))))];
