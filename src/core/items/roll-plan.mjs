import { isPlainObject } from "../deep.mjs";

/**
 * Several rolls on one item (board 92; owner fixes 2026-11-29): a sword with Cut and Sweep, each with its own dice,
 * attribute and cost. Pure.
 * rules.rollUse: "each" (every roll, every result) | "sum" (all added into one total) | "pick" (Use asks which one).
 *   Not set: "pick" (owner 2026-12-05: Fire Bolt rolled Bolt and Unleash together on every use, from anywhere).
 * dice entry.cost: { resource, amount, mode } — what this roll spends from a resource (paid only when it is rolled).
 *   mode "add" (default): on top of the item's own cost · "replace": instead of the item's own cost.
 * rules.useCost: { resource, amount } — what every use of the item or skill spends (owner 2026-11-29).
 * Both costs may say how the amount is worked out (owner 2026-12-05), cost.kind:
 *   "flat" (default) the amount · "current" amount % of what the user has now · "max" amount % of the resource's
 *   total (they need that much) · "half" half of what they have now · "roll" a roll (cost.roll, e.g. "1d6+2").
 * cost.need (optional, owner 2026-12-05): the user must have at least this much of the resource to use it at all.
 */
export const ROLL_USES = Object.freeze(["each", "sum", "pick"]);
export const COST_MODES = Object.freeze(["add", "replace"]);
export const COST_KINDS = Object.freeze(["flat", "current", "max", "half", "roll"]);
const COST_ROLL = /^\d{1,3}d\d{1,4}(\s*[+-]\s*\d{1,6})?$/i;
const kindOf = (c) => (COST_KINDS.includes(c?.kind) ? c.kind : "flat");

export function costErrors(c, f, err) {
  if (c === undefined || c === null) return;
  if (!isPlainObject(c)) return err(f, "a resource and an amount");
  const amount = c.amount ?? 0;
  const kind = kindOf(c);
  if (c.kind !== undefined && !COST_KINDS.includes(c.kind)) err(`${f}.kind`, "a number, % of now, % of total, half or a roll");
  if (kind === "current" || kind === "max") { if (!(Number.isInteger(amount) && amount >= 0 && amount <= 100)) err(`${f}.amount`, "0 to 100 %"); }
  else if (kind === "roll") { if (!COST_ROLL.test(String(c.roll ?? "").trim())) err(`${f}.roll`, "a roll like 1d6 or 2d4+1"); }
  else if (kind === "flat" && !(Number.isInteger(amount) && amount >= 0 && amount <= 999999)) err(`${f}.amount`, "0 to 999999");
  if (paysSomething({ ...c, resource: "x" }) && (typeof c.resource !== "string" || !c.resource)) err(`${f}.resource`, "pick a resource");
  if (c.mode !== undefined && !COST_MODES.includes(c.mode)) err(`${f}.mode`, "add or replace");
  if (c.need !== undefined && c.need !== null && !(Number.isInteger(c.need) && c.need >= 0 && c.need <= 999999)) err(`${f}.need`, "0 to 999999");
}

/** Checks rules.rollUse and each roll's cost. err(path, message) */
export function validateRollPlan(rules, err) {
  if (rules.rollUse !== undefined && !ROLL_USES.includes(rules.rollUse)) err("rollUse", "each, sum or pick");
  (rules.dice ?? []).forEach((d, i) => costErrors(d.cost, `dice[${i}].cost`, err));
  costErrors(rules.useCost, "useCost", err);
}

const flavorOf = (label) => String(label ?? "").replace(/[[\]{}()]/g, "").trim().slice(0, 40);

/**
 * The Foundry roll text of one resolved roll (dice/dice.mjs resolveDice), with its name as the roll's label.
 * → string | null (null when it cannot be resolved yet)
 */
/**
 * The number added to the dice, as roll text. Board 109 A: once a row adds two modifiers each one is named, so the
 * roll shows where it comes from ("+3[Strength]+2[Swords]+1"); otherwise one number ("+6").
 */
export function flatText(r) {
  const parts = r?.parts ?? [];
  if (parts.length < 2 || parts.some((p) => !Number.isFinite(p.value))) return r?.flat ? (r.flat > 0 ? `+${r.flat}` : `${r.flat}`) : "";
  const term = (v, label) => `${v < 0 ? "-" : "+"}${Math.abs(v)}${label ? `[${flavorOf(label)}]` : ""}`;
  return parts.map((p) => term(p.value, p.label)).join("") + (r.bonus ? term(r.bonus) : "");
}

export function rollText(entry, r) {
  if (!r?.known) return null;
  const tag = flavorOf(entry.name || entry.label);
  const label = tag ? `[${tag}]` : "";
  // Range ("1d21+17") and Fixed ("16") bring their own roll; dice are count, faces and the flat part.
  const bare = r.roll ? r.roll : `${r.count}d${r.faces}${flatText(r)}`;
  // Advantage / disadvantage keep the higher / lower of two, for every kind of roll (the pool goes unlabelled).
  if (entry.rollMode === "advantage") return `{${bare},${bare}}kh`;
  if (entry.rollMode === "disadvantage") return `{${bare},${bare}}kl`;
  if (r.roll) {
    // The label goes on the first term.
    const m = /^(\d*d\d+|\d+)(.*)$/.exec(r.roll);
    return m ? `${m[1]}${label}${m[2]}` : r.roll;
  }
  return `${r.count}d${r.faces}${label}${flatText(r)}`;
}

/**
 * Which rolls a use makes and how. entries: the item's rollable dice. choice: a roll's index, "all", or null.
 * → { mode, chosen: [entry], ask } — ask: true when the player must pick first ("pick" with several and no choice).
 */
export function planRolls(rules, entries, choice = null) {
  const list = entries ?? [];
  const mode = ROLL_USES.includes(rules?.rollUse) ? rules.rollUse : "pick";
  if (list.length <= 1) return { mode: "each", chosen: list.slice(0, 1), ask: false };
  if (Number.isInteger(choice) && list[choice]) return { mode: "each", chosen: [list[choice]], ask: false };
  if (choice === "all") return { mode: mode === "pick" ? "each" : mode, chosen: list, ask: false };
  if (mode === "pick") return { mode, chosen: [], ask: true };
  return { mode, chosen: list, ask: false };
}

/** A roll's name as the sheet shows it: its own label ("Bolt"), else its name, else its type ("Damage"). */
export const rollName = (d, i = 0) => String(d?.style?.label ?? "").trim() || d?.name || d?.label || `#${i + 1}`;

export function paysSomething(c) {
  if (!isPlainObject(c)) return false;
  const kind = kindOf(c);
  if (kind === "half") return Boolean(c.resource);
  if (kind === "roll") return Boolean(c.resource) && COST_ROLL.test(String(c.roll ?? "").trim());
  return Boolean(c.resource) && c.amount > 0;
}

/**
 * The costs of a use before they are worked out (owner 2026-12-05): the item's own cost unless a chosen roll replaces
 * it, then each chosen roll's. → [{ resource, kind, amount, roll }]
 */
export function costParts(rules, chosen) {
  const replacing = chosen.some((e) => paysSomething(e.cost) && e.cost.mode === "replace");
  const list = [...(!replacing && paysSomething(rules?.useCost) ? [rules.useCost] : []), ...chosen.map((e) => e.cost).filter(paysSomething)];
  return list.map((c) => ({ resource: c.resource, kind: kindOf(c), amount: c.amount ?? 0, roll: kindOf(c) === "roll" ? String(c.roll).trim() : null, need: c.need > 0 ? c.need : 0 }));
}

/** The first "needs at least" the user does not meet. have(resource) → { value } → { resource, amount } | null */
export function unmetNeed(parts, have) {
  const by = new Map();
  for (const p of parts) if (p.need > 0) by.set(p.resource, Math.max(by.get(p.resource) ?? 0, p.need));
  for (const [resource, need] of by) if ((have(resource)?.value ?? 0) < need) return { resource, amount: need };
  return null;
}

/**
 * What one cost takes now, worked out from what the user has (have: { value, max }). Percent and half round up.
 * → number, or null for a roll (not known until it is rolled).
 */
export function costAmount(c, have = {}) {
  const kind = kindOf(c);
  const value = have?.value ?? 0;
  const amount = c?.amount ?? 0;
  if (kind === "roll") return null;
  if (kind === "current") return Math.ceil((value * amount) / 100);
  if (kind === "max") return Math.ceil(((have?.max ?? 0) * amount) / 100);
  if (kind === "half") return Math.ceil(value / 2);
  return amount;
}

/** Can the user not pay this cost now (less than it takes, or less than its "needs at least")? A roll never blocks. */
export function costShort(c, have = {}) {
  return costsShort([c], () => have);
}

/**
 * Can the user not pay these costs together? They are added up per resource like priceCosts pays them (each worked
 * out from what the user has now), so a use cost of 5 and a roll cost of 5 need 10. have(resource) → { value, max }
 */
export function costsShort(costs, have) {
  const by = new Map();
  for (const c of costs ?? []) {
    if (!paysSomething(c)) continue;
    const r = have(c.resource) ?? {};
    const sum = by.get(c.resource) ?? { value: r.value ?? 0, take: 0, need: 0 };
    sum.take += costAmount(c, r) ?? 0;
    if (c.need > 0) sum.need = Math.max(sum.need, c.need);
    by.set(c.resource, sum);
  }
  for (const s of by.values()) if (s.value < s.take || s.value < s.need) return true;
  return false;
}

/**
 * What those parts take, added up per resource. have(resource) → { value, max }; rollTotal(formula) → number (async ok).
 * Percent and half round up, so a cost is never 0 while there is something to pay. → [{ resource, amount }]
 */
export async function priceCosts(parts, { have, rollTotal }) {
  const by = new Map();
  for (const p of parts) {
    const r = have(p.resource) ?? { value: 0, max: 0 };
    const n = p.kind === "roll" ? Math.max(0, Math.floor(Number(await rollTotal(p.roll)) || 0)) : costAmount(p, r);
    if (n > 0) by.set(p.resource, (by.get(p.resource) ?? 0) + n);
  }
  return [...by].map(([resource, amount]) => ({ resource, amount }));
}

/** A cost in words for the card: "5", "10% of now", "25% of total", "half", "1d6". */
export function costText(c, L) {
  const base = costBase(c, L);
  return c?.need > 0 ? `${base} · ${L("BUXA.Config.CostNeedShort").replace("{n}", c.need)}` : base;
}

function costBase(c, L) {
  const kind = kindOf(c);
  if (kind === "flat") return String(c.amount ?? 0);
  if (kind === "roll") return String(c.roll ?? "");
  if (kind === "half") return L("BUXA.Config.CostKindShort.half");
  return `${c.amount ?? 0}% ${L(`BUXA.Config.CostKindShort.${kind}`)}`;
}

/** What the chosen rolls cost, added up per resource. → [{ resource, amount }] */
export function rollCosts(chosen) {
  return useCosts({}, chosen);
}

/**
 * What a use costs (owner 2026-11-29): the item's own cost, plus each chosen roll's "add" cost; a chosen roll with a
 * "replace" cost is paid instead of the item's own cost. Added up per resource. → [{ resource, amount }]
 */
export function useCosts(rules, chosen) {
  const by = new Map();
  const put = (c) => by.set(c.resource, (by.get(c.resource) ?? 0) + c.amount);
  const replacing = chosen.some((e) => paysSomething(e.cost) && e.cost.mode === "replace");
  if (!replacing && paysSomething(rules?.useCost)) put(rules.useCost);
  for (const e of chosen) if (paysSomething(e.cost)) put(e.cost);
  return [...by].map(([resource, amount]) => ({ resource, amount }));
}
