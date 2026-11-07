/**
 * Stat increases (spec items R29–R33). Pure.
 * effective = max(0, 1 + sum(percent)/100) × (base + sum(flat)); independent of item order.
 * Only revealed or locked entries count (hidden/GM-only stay secret until revealed).
 */
export const COUNTED_DISCOVERY = new Set(["revealed", "locked"]);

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

/** Active entries for one target from many items, given each item's equipped state. */
export function activeIncreasesFor(targetKey, items) {
  const out = [];
  for (const { rules, equipped, quantity } of items) {
    if (!(quantity > 0)) continue;
    for (const inc of rules.increases) {
      if (`${inc.target.kind}:${inc.target.key}` !== targetKey) continue;
      if (inc.activation === "equipped" && !equipped) continue;
      out.push(inc);
    }
  }
  return out;
}

/** Display text for one increase, e.g. "+1", "+10%", "−2". */
export function formatIncrease(inc) {
  const sign = inc.value < 0 ? "−" : "+";
  const n = Math.abs(inc.value);
  return `${sign}${Number.isInteger(n) ? n : n.toFixed(1)}${inc.mode === "percent" ? "%" : ""}`;
}
