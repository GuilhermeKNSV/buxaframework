/**
 * Progression actions: validate, then change the ledger (spec progression R12-R31). Pure.
 * Each returns { ok: true, ledger, ... } or { ok: false, reason, ...details }; a refused
 * action never returns a changed ledger (I9).
 * `bonusFor(kind, id)` returns active item increases for a target; `sourcesFor(id)` names them.
 */
import { addSpend, removeSpend, availableOf, pointsConfig, withLevel, addClaim, dropClaims, reconcile, levelOf, investedIn } from "./ledger.mjs";
import { attributeState, borrowedForClaim } from "./stats.mjs";
import { findAttribute, findProficiency } from "./config.mjs";

const noBonus = () => [];

function targetOf(cfg, pool, target) {
  return pool === "attribute" ? findAttribute(cfg, target) : findProficiency(cfg, target);
}

/** Additive spend of `amount` points (R18, I6). */
export function spendPoints(cfg, ledger, { pool, target, amount, at = 0 }, bonusFor = noBonus) {
  if (!Number.isInteger(amount) || amount <= 0) return { ok: false, reason: "bad-amount" };
  const points = pointsConfig(cfg, pool);
  if (!points?.enabled) return { ok: false, reason: "pool-off" };
  const entry = targetOf(cfg, pool, target);
  if (!entry) return { ok: false, reason: "unknown-target" };
  const have = availableOf(ledger, cfg, pool);
  if (have < amount) return { ok: false, reason: "not-enough-points", have, need: amount };
  if (pool === "attribute") {
    const st = attributeState(cfg, entry, ledger, bonusFor("attribute", target));
    if (st.ready) return { ok: false, reason: "rebirth-ready" };
    if (st.room < amount) return { ok: false, reason: "over-cap", room: st.room };
  }
  return { ok: true, ledger: addSpend(ledger, { pool, target, amount, at }) };
}

/**
 * Refund points from a target (R33-style permission: GM, or owners when the pool allows).
 * Claimed, fully backed rebirth cycles are never refunded (R30).
 */
export function refundPoints(cfg, ledger, { pool, target, amount }, { isGM = false } = {}, bonusFor = noBonus) {
  if (!Number.isInteger(amount) || amount <= 0) return { ok: false, reason: "bad-amount" };
  const points = pointsConfig(cfg, pool);
  if (!isGM && !points?.playersCanRefund) return { ok: false, reason: "not-allowed" };
  let floor = 0;
  const attr = pool === "attribute" ? findAttribute(cfg, target) : null;
  if (attr) floor = attributeState(cfg, attr, ledger, bonusFor("attribute", target)).refundFloor;
  const invested = investedIn(ledger, pool, target);
  if (invested - amount < floor) return { ok: false, reason: "below-floor", max: Math.max(0, invested - floor) };
  const out = removeSpend(ledger, { pool, target, amount });
  if (!out) return { ok: false, reason: "below-floor", max: invested };
  // A borrowed rebirth the refunded points held up goes too (R28, R31): its tier is not kept for free.
  const v = revokeUnsupported(cfg, out, bonusFor);
  return { ok: true, ledger: v.ledger, revoked: v.revoked };
}

/** Revoke every claim whose support is gone, newest first, per attribute (R28, I5). */
export function revokeUnsupported(cfg, ledger, bonusFor = noBonus) {
  let out = ledger;
  const revoked = [];
  for (const attr of cfg.attributes) {
    if (!attr.rebirth.enabled) continue;
    let st = attributeState(cfg, attr, out, bonusFor("attribute", attr.id));
    let count = 0;
    while (st.claimed > 0 && st.unsupported.includes(st.claimed)) {
      out = dropClaims(out, attr.id, 1);
      count += 1;
      st = attributeState(cfg, attr, out, bonusFor("attribute", attr.id));
    }
    if (count) revoked.push({ attribute: attr.id, count });
  }
  return { ledger: out, revoked };
}

/** Level change: grants follow the level; a lower level refunds spends (R13-R15). */
export function changeLevel(cfg, ledger, level, { prefer = [] } = {}, bonusFor = noBonus) {
  if (!Number.isInteger(level) || level < 0 || level > 9999) return { ok: false, reason: "bad-level" };
  if (level === levelOf(ledger, cfg)) return { ok: false, reason: "no-change" };
  const r = withLevel(ledger, cfg, level, { prefer });
  const v = revokeUnsupported(cfg, r.ledger, bonusFor);
  return { ok: true, ledger: v.ledger, refunds: r.refunds, revoked: v.revoked, from: levelOf(ledger, cfg), to: level };
}

/** After a config change or a bonus change: refund shortfalls and revoke unsupported rebirths (answer 17). */
export function recalculate(cfg, ledger, bonusFor = noBonus) {
  const r = reconcile(ledger, cfg);
  const v = revokeUnsupported(cfg, r.ledger, bonusFor);
  return { ledger: v.ledger, refunds: r.refunds, revoked: v.revoked, changed: r.refunds.length > 0 || v.revoked.length > 0 };
}

/** Claim the next rebirth (R24-R27). `sourcesFor(attrId)` lists bonus sources [{ uuid, name, amount }]. */
export function claimRebirth(cfg, ledger, attrId, { at = 0 } = {}, bonusFor = noBonus, sourcesFor = () => []) {
  const attr = findAttribute(cfg, attrId);
  if (!attr) return { ok: false, reason: "unknown-target" };
  if (!attr.rebirth.enabled) return { ok: false, reason: "no-rebirth" };
  const st = attributeState(cfg, attr, ledger, bonusFor("attribute", attrId));
  if (!st.ready) return { ok: false, reason: "not-ready" };
  const need = borrowedForClaim(st, attr.rebirth.maxPoints);
  const borrowed = need > 0 ? sourcesFor(attrId).map((s) => ({ ...s })) : [];
  if (need > 0 && !borrowed.length) borrowed.push({ uuid: null, name: "bonus", amount: need });
  return { ok: true, ledger: addClaim(ledger, attrId, { at, borrowed }), borrowed: need, tier: st.claimed + 1, attribute: attrId };
}
