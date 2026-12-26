/**
 * Charges (spec items R19–R26). Pure.
 * The used count lives on the actor's copy (flag `usage`, versioned); the item rules hold the max.
 * Remaining is never negative; lowering max below used counts as exhausted, never as debt (R25).
 */
export const USAGE_VERSION = 1;

export function readUsed(usageFlag) {
  return usageFlag?.schemaVersion === USAGE_VERSION && Number.isInteger(usageFlag.used) && usageFlag.used >= 0 ? usageFlag.used : 0;
}

/** Charges used on this copy. A copy nobody used yet is full, or empty when the item starts that way (`uses.start`). */
/** The max in force. A max that follows the character is only known where its numbers are (charge-rules withMax), so the
 *  last use leaves it on the item for the places that only have the rules. */
function maxOf(uses, usageFlag) {
  if (!uses) return 0;
  return uses.maxPlus && uses.baseMax === undefined && Number.isInteger(usageFlag?.max) ? Math.max(uses.max, usageFlag.max) : uses.max;
}
export function usedOf(rules, usageFlag) {
  const max = maxOf(rules?.uses, usageFlag);
  if (usageFlag?.schemaVersion !== USAGE_VERSION) return rules?.uses?.start === "empty" ? max : 0;
  return Math.min(readUsed(usageFlag), max);
}
/** The used count of a fresh copy (one of a stack was used up). */
export const freshUsed = (rules) => usedOf(rules, null);

export function chargeState(rules, usageFlag) {
  if (!rules.uses) return { limited: false, max: null, used: 0, remaining: null, exhausted: false };
  const max = maxOf(rules.uses, usageFlag);
  const used = usedOf(rules, usageFlag);
  return { limited: true, max, used, remaining: max - used, exhausted: used >= max };
}

/**
 * Decides whether a use may happen (preflight, R20). Returns { ok:true } or { ok:false, reason }.
 * `owned`: the item belongs to an actor the user owns; `quantity`: stack size; `charges: false`: whether there are
 * enough charges is asked elsewhere (charge-rules: a roll can take none, or several).
 */
export function canUse({ rules, usageFlag, owned, quantity, broken = false, charges = true }) {
  if (!owned) return { ok: false, reason: "not-owned" };
  // A broken item (board 27, Q3) does nothing until it is repaired.
  if (broken) return { ok: false, reason: "broken" };
  if (!(quantity > 0)) return { ok: false, reason: "no-quantity" };
  if (charges && chargeState(rules, usageFlag).exhausted) return { ok: false, reason: "exhausted" };
  return { ok: true };
}

/** Next usage flag after spending n charges (unlimited items do not track usage). The turn count runs on. */
export function spendBy(rules, usageFlag, n = 1) {
  if (!rules.uses) return null;
  const next = { schemaVersion: USAGE_VERSION, used: Math.min(usedOf(rules, usageFlag) + n, rules.uses.max) };
  if (rules.uses.maxPlus) next.max = rules.uses.max;
  if (Number.isInteger(usageFlag?.turns)) next.turns = usageFlag.turns;
  return next;
}
export const spendOne = (rules, usageFlag) => spendBy(rules, usageFlag, 1);

/** Next usage flag after a full recharge; fails when already full (R26). */
export function recharge(rules, usageFlag) {
  if (!rules.uses) return { ok: false, reason: "unlimited" };
  if (usedOf(rules, usageFlag) === 0) return { ok: false, reason: "full" };
  return { ok: true, usage: { schemaVersion: USAGE_VERSION, used: 0 } };
}

/**
 * What happens to the item after a use that left it empty (R24):
 * "none" (still has charges), "disable", "destroy-one" (stack loses one, charges reset), "break" (until repaired),
 * "transform". Destroy or transform is blocked while the item holds stored contents. luck: 0..100, against
 * `exhaustChance` (above it the item just stays, empty).
 */
export function exhaustOutcome(rules, usageAfter, { holdsContents = false, luck = 0 } = {}) {
  if (!rules.uses || usedOf(rules, usageAfter) < rules.uses.max) return { action: "none" };
  const action = rules.uses.onExhaust;
  if (action !== "disable" && luck >= (rules.uses.exhaustChance ?? 100)) return { action: "disable", spared: true };
  if ((action === "destroy" || action === "transform") && holdsContents) return { action: "disable", blocked: "holds-contents" };
  if (action === "destroy") return { action: "destroy-one" };
  if (action === "break") return { action: "break" };
  if (action === "transform") return { action: "transform", to: rules.uses.transformTo };
  return { action: "disable" };
}

// ---- Recharge amounts, costs, turns, rests, materials (items R72-R73; design m2d/Charges) --------------

/** Restore `amount` uses (0 or missing = all). Fails when already full. */
export function restoreBy(rules, usageFlag, amount = 0) {
  if (!rules.uses) return { ok: false, reason: "unlimited" };
  // A max lowered below the used count is exhausted, not debt (R25): restore from the max, else +1 shows no charge.
  const used = usedOf(rules, usageFlag);
  if (used === 0) return { ok: false, reason: "full" };
  const back = Number.isInteger(amount) && amount > 0 ? Math.min(amount, used) : used;
  return { ok: true, restored: back, usage: { ...(usageFlag ?? {}), schemaVersion: USAGE_VERSION, used: used - back } };
}

/** Take back `amount` restored uses (undo of a restore) as a delta on the current value, never past the max. */
export function unrestoreBy(rules, usageFlag, amount) {
  const used = rules.uses ? usedOf(rules, usageFlag) : readUsed(usageFlag);
  const next = rules.uses && Number.isInteger(amount) && amount > 0 ? Math.min(rules.uses.max, used + amount) : used;
  return { ...(usageFlag ?? {}), schemaVersion: USAGE_VERSION, used: next };
}

/**
 * What the recharge button costs: nothing, a flat amount, or a percent of the resource's max (rounded up).
 * `resource`: the payer's resource state { value, max } (or null). Returns { resource, amount, canPay }.
 */
export function buttonCost(rules, resource) {
  const cost = rules.uses?.recharge?.cost;
  if (!cost || cost.kind === "free" || !cost.resource) return { resource: null, amount: 0, canPay: true };
  const amount = cost.kind === "percent" ? Math.ceil(((resource?.max ?? 0) * cost.amount) / 100) : cost.amount;
  return { resource: cost.resource, amount, canPay: (resource?.value ?? 0) >= amount };
}

/**
 * A combat turn passed that counts for this item (the owner's own turn, or any turn): count it, and restore
 * when the count reaches "every". The count lives in the usage flag (`turns`) and starts with the first charge that is
 * missing. amount: what comes back when it is dice (rolled by the caller). Returns { usage, restored } or null.
 */
export function turnTick(rules, usageFlag, amount = rules.uses?.recharge?.turns?.restore ?? 0) {
  const t = rules.uses?.recharge?.turns;
  if (!t) return null;
  const used = usedOf(rules, usageFlag);
  if (used === 0) return usageFlag?.turns ? { restored: 0, usage: { ...usageFlag, turns: 0 } } : null;
  const count = (Number.isInteger(usageFlag?.turns) ? usageFlag.turns : 0) + 1;
  if (count < t.every) return { restored: 0, usage: { ...(usageFlag ?? {}), schemaVersion: USAGE_VERSION, used, turns: count } };
  const r = restoreBy(rules, usageFlag, amount);
  return { restored: r.ok ? r.restored : 0, usage: { ...(r.ok ? r.usage : { ...(usageFlag ?? {}), schemaVersion: USAGE_VERSION, used }), turns: 0 } };
}

/** A rest finished: a long rest also counts as a short one; "day" waits for a new day. Returns the restore result or null. */
export function restRecharge(rules, usageFlag, restType, { newDay = false, amount = rules.uses?.recharge?.restRestore ?? 0 } = {}) {
  const want = rules.uses?.recharge?.rest;
  if (!want || want === "none") return null;
  if (want === "long" && restType !== "long") return null;
  if (want === "day" && !newDay) return null;
  const r = restoreBy(rules, usageFlag, amount);
  return r.ok ? r : null;
}

/** Material recharge (R73): the dropped item came from the material's world item. */
export const materialMatches = (rules, droppedOrigin) => Boolean(rules.uses?.recharge?.material?.origin) && rules.uses.recharge.material.origin === droppedOrigin;

/** "When used" amounts (R75): "+5", "-5", "2d4", "-1d6". */
export const ON_USE_AMOUNT = /^[+-]?(\d{1,4}|\d{0,2}d\d{1,4}([+-]\d{1,4})?)$/;
