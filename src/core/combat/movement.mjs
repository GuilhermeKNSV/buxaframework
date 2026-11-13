/**
 * Movement ruler numbers (board 42; owner 2026-11-13). Pure.
 * Foundry's token ruler measures a path made of the token's movement history this turn ("passed" waypoints) and the
 * new move ("planned"); each waypoint carries the measurement from the start of the path. Buxa shows one label at the
 * end: this move, what was walked before it, and the turn total against the speed.
 */

const amount = (m) => {
  if (!m) return 0;
  const v = Number.isFinite(m.cost) ? m.cost : m.distance;
  return Number.isFinite(v) ? v : 0;
};

/** How far the token had walked before this move: the measurement at the last "passed" waypoint before `waypoint`. */
export function walkedBefore(waypoint) {
  let w = waypoint;
  let guard = 0;
  while (w && guard++ < 10000) {
    if (w.stage === "passed") return amount(w.measurement);
    w = w.previous;
  }
  return 0;
}

const round = (n) => Math.round(n * 100) / 100;

/** → { move, walked, total, speed, over } (numbers; speed null when unknown). */
export function moveSummary(waypoint, speed) {
  const total = round(amount(waypoint?.measurement));
  const walked = round(walkedBefore(waypoint?.previous));
  const s = Number(speed);
  const known = Number.isFinite(s) && s > 0;
  return { move: round(Math.max(0, total - walked)), walked, total, speed: known ? s : null, over: known && total > s + 0.01 };
}

/**
 * The speed for a movement action, by dnd5e's own rule for its ruler: the action's speed; walking counts too only for
 * actions that fall back to walking (climb, swim) or that dnd5e does not know.
 */
export function speedFor(speeds, action, { walkFallback = true } = {}) {
  if (!speeds) return null;
  const own = Number(speeds[action] ?? 0) || 0;
  const walk = Number(speeds.walk ?? 0) || 0;
  const best = walkFallback ? Math.max(own, walk) : own;
  return best > 0 ? best : null;
}
