/**
 * Progression ledger (ADR 0007, spec progression R1-R17). Pure accounting.
 * The actor stores events only: level, spends, rebirth claims, GM awards. Awards are derived
 * from the CURRENT config (owner answer 17), so available = awards - spends is never stored.
 * Every function returns a new ledger; inputs are never mutated.
 */
import { isPlainObject, deepClone } from "../deep.mjs";
import { readVersioned } from "../versioned.mjs";

export const LEDGER_VERSION = 1;
export const POOLS = Object.freeze(["attribute", "proficiency"]);

export const emptyLedger = () => ({ schemaVersion: LEDGER_VERSION, rev: 0, seq: 0, level: null, spends: [], claims: {}, awards: [] });

/** Unknown or unversioned data reads as empty (ADR 0001); a known version is shape-checked. */
export function readLedger(stored) {
  const r = readVersioned(stored, [LEDGER_VERSION]);
  if (!r.ok) return { ledger: emptyLedger(), problem: r.reason === "missing" ? null : r.reason };
  const v = r.value;
  const ok = Array.isArray(v.spends) && isPlainObject(v.claims) && Array.isArray(v.awards);
  if (!ok) return { ledger: emptyLedger(), problem: "malformed" };
  return { ledger: { ...emptyLedger(), ...deepClone(v) }, problem: null };
}

export const pointsConfig = (cfg, pool) => (pool === "attribute" ? cfg.attributePoints : cfg.proficiencies.points);
export const levelOf = (ledger, cfg) => (Number.isInteger(ledger.level) ? ledger.level : cfg.level.startingLevel);

/** Points a pool grants at `level`: starting + grant per milestone crossed since the starting level. */
export function grantsAt(points, startingLevel, level) {
  if (!points.enabled) return 0;
  const crossed = Math.max(0, Math.floor(level / points.every) - Math.floor(startingLevel / points.every));
  return points.starting + points.grant * crossed;
}

export function awardsOf(ledger, cfg, pool) {
  const gm = ledger.awards.filter((a) => a.pool === pool).reduce((s, a) => s + a.amount, 0);
  return grantsAt(pointsConfig(cfg, pool), cfg.level.startingLevel, levelOf(ledger, cfg)) + gm;
}

export const spentOf = (ledger, pool) => ledger.spends.filter((s) => s.pool === pool).reduce((s, e) => s + e.amount, 0);
export const investedIn = (ledger, pool, target) =>
  ledger.spends.filter((s) => s.pool === pool && s.target === target).reduce((s, e) => s + e.amount, 0);
export const availableOf = (ledger, cfg, pool) => awardsOf(ledger, cfg, pool) - spentOf(ledger, pool);
export const claimsOf = (ledger, attrId) => ledger.claims[attrId] ?? [];

const nextId = (ledger, prefix) => {
  ledger.seq += 1;
  return `${prefix}${ledger.seq}`;
};

/** Record a spend. Validation (pool, room, availability) is the caller's job (actions.mjs). */
export function addSpend(ledger, { pool, target, amount, at }) {
  const out = deepClone(ledger);
  out.spends.push({ id: nextId(out, "s"), pool, target, amount, at });
  return out;
}

/**
 * Take `amount` back from a target's spends, newest first. Returns null when the target
 * does not hold that much (callers check floors before calling).
 */
export function removeSpend(ledger, { pool, target, amount }) {
  if (investedIn(ledger, pool, target) < amount) return null;
  const out = deepClone(ledger);
  let left = amount;
  for (let i = out.spends.length - 1; i >= 0 && left > 0; i--) {
    const s = out.spends[i];
    if (s.pool !== pool || s.target !== target) continue;
    const take = Math.min(s.amount, left);
    s.amount -= take;
    left -= take;
  }
  out.spends = out.spends.filter((s) => s.amount > 0);
  return out;
}

/**
 * Bring every pool back to available >= 0 by refunding spends (owner answers 3 and 17).
 * Default order is newest first; `prefer` lists targets ("pool:target") to reduce first (R14).
 * @returns {{ ledger: object, refunds: Array<{pool,target,amount}> }}
 */
export function reconcile(ledger, cfg, { prefer = [] } = {}) {
  let out = deepClone(ledger);
  const refunds = [];
  for (const pool of POOLS) {
    let deficit = spentOf(out, pool) - awardsOf(out, cfg, pool);
    if (deficit <= 0) continue;
    const order = [];
    for (const key of prefer) {
      const [p, t] = key.split(":");
      if (p === pool) order.push(t);
    }
    const takeFrom = (target) => {
      const have = investedIn(out, pool, target);
      const take = Math.min(have, deficit);
      if (take <= 0) return;
      out = removeSpend(out, { pool, target, amount: take });
      deficit -= take;
      const prev = refunds.find((r) => r.pool === pool && r.target === target);
      if (prev) prev.amount += take;
      else refunds.push({ pool, target, amount: take });
    };
    for (const t of order) if (deficit > 0) takeFrom(t);
    while (deficit > 0) {
      const newest = [...out.spends].reverse().find((s) => s.pool === pool);
      if (!newest) break;
      const take = Math.min(newest.amount, deficit);
      newest.amount -= take;
      deficit -= take;
      out.spends = out.spends.filter((s) => s.amount > 0);
      const prev = refunds.find((r) => r.pool === pool && r.target === newest.target);
      if (prev) prev.amount += take;
      else refunds.push({ pool, target: newest.target, amount: take });
    }
  }
  return { ledger: out, refunds };
}

/** Set the level and refund whatever the lower level no longer pays for. */
export function withLevel(ledger, cfg, level, opts) {
  const out = deepClone(ledger);
  out.level = level;
  return reconcile(out, cfg, opts);
}

export function addClaim(ledger, attrId, { at, borrowed }) {
  const out = deepClone(ledger);
  const list = out.claims[attrId] ?? [];
  list.push({ id: nextId(out, "c"), at, borrowed: borrowed ?? [] });
  out.claims[attrId] = list;
  return out;
}

/** Remove the newest `count` claims of an attribute (revocation, R28). */
export function dropClaims(ledger, attrId, count) {
  if (count <= 0) return ledger;
  const out = deepClone(ledger);
  const list = out.claims[attrId] ?? [];
  out.claims[attrId] = list.slice(0, Math.max(0, list.length - count));
  if (!out.claims[attrId].length) delete out.claims[attrId];
  return out;
}

export function addAward(ledger, { pool, amount, note, at }) {
  const out = deepClone(ledger);
  out.awards.push({ id: nextId(out, "a"), pool, amount, note: note ?? "", at });
  return out;
}
