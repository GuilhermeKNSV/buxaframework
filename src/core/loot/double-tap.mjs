/**
 * Two clicks on the same map item, close in time and place (owner 2026-12-13: double-click opens its sheet). Foundry's
 * map does not pass the browser's dblclick on, so the clicks are counted from pointerdown. Pure.
 * prev, now: { id, t (ms), x, y } → true when now completes a double click on prev's item.
 */
export const DOUBLE_MS = 400;
export function isDoubleTap(prev, now) {
  if (!prev?.id || !now?.id || prev.id !== now.id) return false;
  return now.t - prev.t <= DOUBLE_MS && Math.hypot(now.x - prev.x, now.y - prev.y) <= 8;
}
