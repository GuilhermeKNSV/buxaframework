/**
 * Owner 2026-12-13: outside combat, a bigger max (an item worn, attribute points spent) fills the current value by
 * the same amount (10/20, a helmet +5 HP → 15/25). Pure.
 * before, after: { [resourceId]: max } → [{ id, delta }] for each max that grew.
 */
export function gainedMax(before, after) {
  const out = [];
  for (const [id, max] of Object.entries(after ?? {})) {
    const was = before?.[id];
    if (Number.isFinite(was) && Number.isFinite(max) && max > was) out.push({ id, delta: max - was });
  }
  return out;
}
