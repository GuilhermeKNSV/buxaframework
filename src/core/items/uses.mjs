/**
 * Charges (spec items R19–R26). Pure.
 * The used count lives on the actor's copy (flag `usage`, versioned); the item rules hold the max.
 * Remaining is never negative; lowering max below used counts as exhausted, never as debt (R25).
 */
export const USAGE_VERSION = 1;

export function readUsed(usageFlag) {
  return usageFlag?.schemaVersion === USAGE_VERSION && Number.isInteger(usageFlag.used) && usageFlag.used >= 0 ? usageFlag.used : 0;
}

export function chargeState(rules, usageFlag) {
  if (!rules.uses) return { limited: false, max: null, used: 0, remaining: null, exhausted: false };
  const max = rules.uses.max;
  const used = Math.min(readUsed(usageFlag), max);
  return { limited: true, max, used, remaining: max - used, exhausted: used >= max };
}

/**
 * Decides whether a use may happen (preflight, R20). Returns { ok:true } or { ok:false, reason }.
 * `owned`: the item belongs to an actor the user owns; `quantity`: stack size.
 */
export function canUse({ rules, usageFlag, owned, quantity }) {
  if (!owned) return { ok: false, reason: "not-owned" };
  if (!(quantity > 0)) return { ok: false, reason: "no-quantity" };
  if (chargeState(rules, usageFlag).exhausted) return { ok: false, reason: "exhausted" };
  return { ok: true };
}

/** Next usage flag after spending one charge (unlimited items do not track usage). */
export function spendOne(rules, usageFlag) {
  if (!rules.uses) return null;
  return { schemaVersion: USAGE_VERSION, used: Math.min(readUsed(usageFlag) + 1, rules.uses.max) };
}

/** Next usage flag after a full recharge; fails when already full (R26). */
export function recharge(rules, usageFlag) {
  if (!rules.uses) return { ok: false, reason: "unlimited" };
  if (readUsed(usageFlag) === 0) return { ok: false, reason: "full" };
  return { ok: true, usage: { schemaVersion: USAGE_VERSION, used: 0 } };
}

/**
 * What happens to the item after a use that left it empty (R24):
 * "none" (still has charges), "disable", "destroy-one" (stack loses one, charges reset), "transform".
 * Destroy or transform is blocked while the item holds stored contents.
 */
export function exhaustOutcome(rules, usageAfter, { holdsContents = false } = {}) {
  if (!rules.uses || readUsed(usageAfter) < rules.uses.max) return { action: "none" };
  const action = rules.uses.onExhaust;
  if ((action === "destroy" || action === "transform") && holdsContents) return { action: "disable", blocked: "holds-contents" };
  if (action === "destroy") return { action: "destroy-one" };
  if (action === "transform") return { action: "transform", to: rules.uses.transformTo };
  return { action: "disable" };
}
