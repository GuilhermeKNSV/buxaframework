import { isPlainObject } from "../deep.mjs";

/**
 * Several rolls on one item (board 92; owner fixes 2026-11-29): a sword with Cut and Sweep, each with its own dice,
 * attribute and cost. Pure.
 * rules.rollUse: "each" (every roll, every result) | "sum" (all added into one total) | "pick" (Use asks which one)
 * dice entry.cost: { resource, amount } — what this roll spends from a resource (paid only when it is rolled).
 */
export const ROLL_USES = Object.freeze(["each", "sum", "pick"]);

/** Checks rules.rollUse and each roll's cost. err(path, message) */
export function validateRollPlan(rules, err) {
  if (rules.rollUse !== undefined && !ROLL_USES.includes(rules.rollUse)) err("rollUse", "each, sum or pick");
  (rules.dice ?? []).forEach((d, i) => {
    if (d.cost === undefined || d.cost === null) return;
    if (!isPlainObject(d.cost)) return err(`dice[${i}].cost`, "a resource and an amount");
    const amount = d.cost.amount ?? 0;
    if (!(Number.isInteger(amount) && amount >= 0 && amount <= 999999)) err(`dice[${i}].cost.amount`, "0 to 999999");
    else if (amount > 0 && (typeof d.cost.resource !== "string" || !d.cost.resource)) err(`dice[${i}].cost.resource`, "pick a resource");
  });
}

const flavorOf = (label) => String(label ?? "").replace(/[[\]{}()]/g, "").trim().slice(0, 40);

/**
 * The Foundry roll text of one resolved roll (dice/dice.mjs resolveDice), with its name as the roll's label.
 * → string | null (null when it cannot be resolved yet)
 */
export function rollText(entry, r) {
  if (!r?.known) return null;
  const tag = flavorOf(entry.name || entry.label);
  const label = tag ? `[${tag}]` : "";
  if (r.roll) {
    // Range ("1d21+17") and Fixed ("16"): the label goes on the first term.
    const m = /^(\d*d\d+|\d+)(.*)$/.exec(r.roll);
    return m ? `${m[1]}${label}${m[2]}` : r.roll;
  }
  const flat = r.flat ? (r.flat > 0 ? `+${r.flat}` : `${r.flat}`) : "";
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

/** What the chosen rolls cost, added up per resource. → [{ resource, amount }] */
export function rollCosts(chosen) {
  const by = new Map();
  for (const e of chosen) {
    const c = e.cost;
    if (!isPlainObject(c) || !c.resource || !(c.amount > 0)) continue;
    by.set(c.resource, (by.get(c.resource) ?? 0) + c.amount);
  }
  return [...by].map(([resource, amount]) => ({ resource, amount }));
}
