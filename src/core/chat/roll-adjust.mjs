/**
 * A roll result changed by the GM in chat before it is dragged (board 120 A, owner 2026-12-13). Pure.
 * Message flag `adjust` = { schemaVersion, rolls: { [rollIndex]: { delta, set, dr } } }
 *   delta: added to the rolled total · set: the number typed with "=" (replaces the total; steps then move it)
 *   dr: { uuid, name, value } a player's damage reduction taken off (the drop on that player skips DR, no double)
 */
export const ADJUST_VERSION = 1;
const LIMIT = 99999;

const int = (v) => (Number.isInteger(v) && Math.abs(v) <= LIMIT ? v : null);
export const NO_ADJUST = Object.freeze({ delta: 0, set: null, dr: null });

/** One roll's change from the flag (anything malformed reads as none). */
export function readAdjust(flag, index) {
  const r = flag?.schemaVersion === ADJUST_VERSION ? flag.rolls?.[index] : null;
  if (!r || typeof r !== "object") return NO_ADJUST;
  const dr = r.dr && typeof r.dr.uuid === "string" && int(r.dr.value) !== null && r.dr.value >= 0
    ? { uuid: r.dr.uuid, name: String(r.dr.name ?? "").slice(0, 80), value: r.dr.value } : null;
  const set = int(r.set);
  return { delta: int(r.delta) ?? 0, set: set !== null && set >= 0 ? set : null, dr };
}

export const isAdjusted = (a) => Boolean(a && (a.delta || a.set !== null || a.dr));

/** The number the tile shows and the drag deals. */
export function adjustedTotal(base, a = NO_ADJUST) {
  const before = a.set ?? (Number(base) || 0) + a.delta;
  return Math.max(0, before - (a.dr?.value ?? 0));
}

/**
 * One change from the panel. op: { kind: "step", n } | { kind: "typed", parsed } (parseAmount) | { kind: "dr", uuid,
 * name, value } (the same player again takes it back) | { kind: "reset" } → the new change.
 */
export function changeAdjust(a, op) {
  const cur = a ?? NO_ADJUST;
  const clamp = (v) => Math.max(-LIMIT, Math.min(LIMIT, Math.round(v)));
  switch (op?.kind) {
    case "step": return cur.set !== null ? { ...cur, set: Math.max(0, clamp(cur.set + op.n)) } : { ...cur, delta: clamp(cur.delta + op.n) };
    case "typed": {
      const p = op.parsed;
      if (!p?.ok || !Number.isFinite(p.number)) return cur;
      if (p.kind === "set") return { ...cur, set: Math.max(0, clamp(p.number)), delta: 0 };
      return changeAdjust(cur, { kind: "step", n: p.sign * p.number });
    }
    case "dr": return cur.dr?.uuid === op.uuid ? { ...cur, dr: null } : { ...cur, dr: { uuid: op.uuid, name: String(op.name ?? ""), value: Math.max(0, Math.round(op.value) || 0) } };
    case "reset": return NO_ADJUST;
    default: return cur;
  }
}

/**
 * The flag with one roll's change written. A cleared change is written as null, not left out: Foundry merges flag
 * updates, so a missing key would keep the old change.
 */
export function writeAdjust(flag, index, a) {
  const rolls = { ...(flag?.schemaVersion === ADJUST_VERSION ? flag.rolls : {}) };
  rolls[index] = isAdjusted(a) ? { delta: a.delta, set: a.set, dr: a.dr } : null;
  return { schemaVersion: ADJUST_VERSION, rolls };
}

/** What the card says under the tile: the rolled number (struck) and each change. → [{ text, kind }] */
export function adjustParts(base, a) {
  if (!isAdjusted(a)) return [];
  const out = [{ text: String(base), kind: "was" }];
  if (a.set !== null) out.push({ text: `= ${a.set}`, kind: "set" });
  else if (a.delta) out.push({ text: a.delta > 0 ? `+${a.delta}` : `−${-a.delta}`, kind: a.delta > 0 ? "up" : "down" });
  if (a.dr) out.push({ text: `− DR ${a.dr.value} · ${a.dr.name}`, kind: "dr" });
  return out;
}
