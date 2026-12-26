/**
 * The number that leaps off an effect and smashes into its unit (owner 2026-12-24). The damage lands on impact.
 * HIT_MS: when it strikes · HIT_GAP: between one number and the next · HIT_END: when it is gone.
 */
export const HIT_MS = 620;
export const HIT_GAP = 240;
export const HIT_END = 1400;
export const HIT_MOST = 6;

/** Until the last of n numbers has struck. */
export const flightTime = (n) => (n > 0 ? HIT_MS + HIT_GAP * (Math.min(n, HIT_MOST) - 1) : 0);

const part = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const out = (u) => 1 - (1 - u) ** 3;
const mix = (a, b, u) => a + (b - a) * u;

/**
 * One frame, t ms after it left. still: reduced motion (it only appears on the unit, on time).
 * → { way: 0 at the effect … 1 at the middle of the unit, lift: px up, scale, alpha, burst: 0…1 | null }
 */
export function hitFrame(t, still = false) {
  if (still) return { way: 1, lift: 0, scale: 1, alpha: t < HIT_MS ? 0 : Math.min(part(t, HIT_MS, HIT_MS + 120), 1 - part(t, HIT_END - 200, HIT_END)), burst: null };
  if (t < 160) { const u = out(part(t, 0, 160)); return { way: 0, lift: 18 * u, scale: mix(0.5, 1.1, u), alpha: u, burst: null }; }
  if (t < 400) { const u = out(part(t, 160, 400)); return { way: 0, lift: mix(18, 24, u), scale: mix(1.1, 1.2, u), alpha: 1, burst: null }; }
  if (t < HIT_MS) { const u = part(t, 400, HIT_MS) ** 2.4; return { way: u, lift: mix(24, 0, u), scale: mix(1.2, 0.95, u), alpha: 1, burst: null }; }
  const u = part(t, HIT_MS, HIT_MS + 70);
  const scale = u < 1 ? mix(0.95, 1.7, u) : mix(1.7, 1.25, out(part(t, HIT_MS + 70, HIT_MS + 240)));
  const b = part(t, HIT_MS, HIT_MS + 260);
  const gone = part(t, HIT_END - 220, HIT_END);
  return { way: 1, lift: 10 * gone, scale, alpha: 1 - gone, burst: b < 1 ? b : null };
}

/** Where the i-th number strikes, screen px from the middle of the unit: the first dead centre, the next ones around it. */
const LAND = [[0, 0], [30, -16], [-30, -20], [28, 20], [-28, 22], [0, -40]];
export const landAt = (i) => LAND[i % LAND.length];

/** How far the unit is knocked, px, t ms after the strike. */
export const recoil = (t, size) => (t < 0 || t > 240 ? 0 : Math.sin((t / 240) * Math.PI * 5) * (1 - t / 240) * size * 0.06);
