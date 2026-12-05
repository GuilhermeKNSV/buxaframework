import { isPlainObject } from "../deep.mjs";

/**
 * Several rolls on one item (board 92; owner fixes 2026-11-29): a sword with Cut and Sweep, each with its own dice,
 * attribute and cost. Pure.
 * rules.rollUse: "each" (every roll, every result) | "sum" (all added into one total) | "pick" (Use asks which one)
 * dice entry.cost: { resource, amount, mode } — what this roll spends from a resource (paid only when it is rolled).
 *   mode "add" (default): on top of the item's own cost · "replace": instead of the item's own cost.
 * rules.useCost: { resource, amount } — what every use of the item or skill spends (owner 2026-11-29).
 */
export const ROLL_USES = Object.freeze(["each", "sum", "pick"]);
export const COST_MODES = Object.freeze(["add", "replace"]);

function costErrors(c, f, err) {
  if (c === undefined || c === null) return;
  if (!isPlainObject(c)) return err(f, "a resource and an amount");
  const amount = c.amount ?? 0;
  if (!(Number.isInteger(amount) && amount >= 0 && amount <= 999999)) err(`${f}.amount`, "0 to 999999");
  else if (amount > 0 && (typeof c.resource !== "string" || !c.resource)) err(`${f}.resource`, "pick a resource");
  if (c.mode !== undefined && !COST_MODES.includes(c.mode)) err(`${f}.mode`, "add or replace");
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
  if (r.roll) {
    // Range ("1d21+17") and Fixed ("16"): the label goes on the first term.
    const m = /^(\d*d\d+|\d+)(.*)$/.exec(r.roll);
    return m ? `${m[1]}${label}${m[2]}` : r.roll;
  }
  const flat = flatText(r);
  const one = `${r.count}d${r.faces}${label}${flat}`;
  if (entry.rollMode === "advantage") return `{${r.count}d${r.faces}${flat},${r.count}d${r.faces}${flat}}kh`;
  if (entry.rollMode === "disadvantage") return `{${r.count}d${r.faces}${flat},${r.count}d${r.faces}${flat}}kl`;
  return one;
}

/**
 * Which rolls a use makes and how. entries: the item's rollable dice. choice: a roll's index, "all", or null.
 * → { mode, chosen: [entry], ask } — ask: true when the player must pick first ("pick" with several and no choice).
 */
export function planRolls(rules, entries, choice = null) {
  const list = entries ?? [];
  const mode = ROLL_USES.includes(rules?.rollUse) ? rules.rollUse : "each";
  if (list.length <= 1) return { mode: "each", chosen: list.slice(0, 1), ask: false };
  if (Number.isInteger(choice) && list[choice]) return { mode: "each", chosen: [list[choice]], ask: false };
  if (choice === "all") return { mode: mode === "pick" ? "each" : mode, chosen: list, ask: false };
  if (mode === "pick") return { mode, chosen: [], ask: true };
  return { mode, chosen: list, ask: false };
}

const paysSomething = (c) => isPlainObject(c) && c.resource && c.amount > 0;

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
