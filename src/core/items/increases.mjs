/**
 * Stat increases (spec items R29–R33). Pure.
 * effective = max(0, 1 + sum(percent)/100) × (base + sum(flat)); independent of item order.
 * Only revealed or locked entries count (hidden/GM-only stay secret until revealed). A bonus of a special rule (a set, a
 * DNA level…) has no such mark: it counts.
 */
export const COUNTED_DISCOVERY = new Set([undefined, "revealed", "locked"]);

export function sumIncreases(entries) {
  let flat = 0;
  let percent = 0;
  for (const e of entries) {
    if (!COUNTED_DISCOVERY.has(e.discovery)) continue;
    if (e.mode === "flat") flat += e.value;
    else if (e.mode === "percent") percent += e.value;
  }
  return { flat, percent };
}

export function applyIncreases(base, entries) {
  const { flat, percent } = sumIncreases(entries);
  const multiplier = Math.max(0, 1 + percent / 100);
  return { value: multiplier * (base + flat), flat, percent, multiplier };
}

/** Display text for one increase, e.g. "+1", "+10%", "−2". */
export function formatIncrease(inc) {
  const sign = inc.value < 0 ? "−" : "+";
  const n = Math.abs(inc.value);
  return `${sign}${Number.isInteger(n) ? n : n.toFixed(1)}${inc.mode === "percent" ? "%" : ""}`;
}
