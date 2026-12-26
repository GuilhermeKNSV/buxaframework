import { isPlainObject } from "../deep.mjs";

/**
 * Special rules of skills while they are played (owner 2026-12-22): cast time, hold to charge, channel, combo, area,
 * bounce. Pure.
 *
 * Actor flag (flags.buxaframework.play), each part only while it goes on, and only in the fight it started in:
 *   cast:    { item, group, more, charge, fight, ready: round it goes off }
 *   hold:    { item, group, more, fight, round: round it started }
 *   channel: { item, group, targets: [token uuid], left: turns left | null (until stopped), fight }
 */
export const PLAY_PARTS = Object.freeze(["cast", "hold", "channel"]);
export function readPlay(flag, fightId) {
  const out = {};
  for (const k of PLAY_PARTS) { const p = flag?.[k]; if (isPlainObject(p) && typeof p.item === "string" && fightId && p.fight === fightId) out[k] = p; }
  return out;
}
/** The flag with one part set, or taken out (part null). Parts of other fights go. */
export function withPlay(flag, fightId, key, part) {
  const out = readPlay(flag, fightId);
  if (part) out[key] = part; else delete out[key];
  return out;
}
export const chargeOf = (hold, round, max) => Math.max(0, Math.min(max, round - hold.round));

/** "Right after": this round or the one before in the same fight; outside a fight, within a minute. last: { fight, round, at } */
export const COMBO_MS = 60000;
export function comboFresh(last, fight, now) {
  if (!last) return false;
  return fight ? last.fight === fight.id && fight.round - last.round <= 1 : !last.fight && now - last.at <= COMBO_MS;
}

// ── On the map ──────────────────────────────────────────────────────────────────────────────────────────────────
const CONE = Math.atan(0.5); // as wide at its end as it is long
/**
 * The shape for a pointer position. from: the caster's centre { x, y, r (half its size) } | null; grid: px of a square.
 * → { kind: "circle", x, y, r } | { kind: "poly", points: [{ x, y }] }
 */
export function areaShape(rule, from, at, grid) {
  const len = rule.size * grid;
  if (rule.shape === "circle") {
    let { x, y } = at;
    if (from) {
      const d = Math.hypot(x - from.x, y - from.y), reach = rule.range * grid + from.r;
      if (d > reach) { x = from.x + ((x - from.x) * reach) / d; y = from.y + ((y - from.y) * reach) / d; }
    }
    return { kind: "circle", x, y, r: len };
  }
  const a = Math.atan2(at.y - from.y, at.x - from.x);
  const go = (ox, oy, ang, d) => ({ x: ox + Math.cos(ang) * d, y: oy + Math.sin(ang) * d });
  if (rule.shape === "cone") {
    const side = len / Math.cos(CONE);
    return { kind: "poly", points: [{ x: from.x, y: from.y }, go(from.x, from.y, a - CONE, side), go(from.x, from.y, a + CONE, side)] };
  }
  // A line starts at the caster's edge and is one square wide.
  const s = go(from.x, from.y, a, from.r), e = go(s.x, s.y, a, len), up = a + Math.PI / 2, h = grid / 2;
  return { kind: "poly", points: [go(s.x, s.y, up, h), go(e.x, e.y, up, h), go(e.x, e.y, up, -h), go(s.x, s.y, up, -h)] };
}
function inside(shape, p) {
  if (shape.kind === "circle") return Math.hypot(p.x - shape.x, p.y - shape.y) <= shape.r + 0.5;
  const pts = shape.points;
  let sign = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const c = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (Math.abs(c) < 0.5) continue;
    if (sign && Math.sign(c) !== sign) return false;
    sign = Math.sign(c);
  }
  return true;
}
/** The middle of every square a token covers. t: { x, y (its corner), w, h } in px */
function cells(t, grid) {
  const nx = Math.max(1, Math.round(t.w / grid)), ny = Math.max(1, Math.round(t.h / grid));
  return Array.from({ length: nx * ny }, (_, i) => ({ x: t.x + (t.w * ((i % nx) + 0.5)) / nx, y: t.y + (t.h * (Math.floor(i / nx) + 0.5)) / ny }));
}
/** Who the shape catches: one covered square is enough. me: the caster's token id. */
export function caught(shape, rule, tokens, { me = null, side = null, grid }) {
  return tokens.filter((t) => (t.id !== me || (rule.shape === "circle" && rule.who !== "enemies"))
    && (rule.who === "all" || side === null || (rule.who === "allies") === (t.disposition === side))
    && cells(t, grid).some((p) => inside(shape, p)));
}

/** Bounces: each jump goes to the nearest one not hit yet, measured from the last one hit. tokens: [{ id, x, y (centres) }] */
export function bounces(firstIds, tokens, { n, range, grid }) {
  const hit = new Set(firstIds);
  let at = tokens.find((t) => t.id === firstIds.at(-1));
  const out = [];
  while (at && out.length < n) {
    const from = at;
    const next = tokens.filter((t) => !hit.has(t.id)).map((t) => ({ t, d: Math.hypot(t.x - from.x, t.y - from.y) })).filter((e) => e.d <= range * grid + grid / 2).sort((a, b) => a.d - b.d)[0]?.t;
    if (!next) break;
    hit.add(next.id);
    out.push(next);
    at = next;
  }
  return out;
}
/** What the k-th bounce (1, 2…) still does of a total. */
export const weaker = (total, less, k) => Math.floor(total * (1 - less / 100) ** k + 1e-9);

// ── Costs ───────────────────────────────────────────────────────────────────────────────────────────────────────
export const cheaper = (costs, pct) => (pct > 0 ? costs.map((c) => ({ ...c, amount: Math.floor(c.amount * (1 - pct / 100)) })).filter((c) => c.amount > 0) : costs);
/**
 * Overcast: what is missing is paid with another resource. have(id) → amount.
 * → { costs, swap: 0 } when nothing is missing; { costs, swap: n } with the new costs; null when that is not enough either
 */
export function overcastCosts(costs, rule, resource, have) {
  let missing = 0;
  const out = [];
  let own = 0;
  for (const c of costs) {
    if (c.resource === resource) { own += c.amount; continue; }
    const pay = Math.min(c.amount, Math.max(0, have(c.resource)));
    missing += c.amount - pay;
    if (pay > 0) out.push({ ...c, amount: pay });
  }
  if (!missing) return { costs, swap: 0 };
  const swap = Math.ceil(missing * rule.rate);
  // It may leave someone at 1, never drop them.
  if (have(resource) <= own + swap) return null;
  return { costs: [...out, { resource, amount: own + swap }], swap };
}

/** Did a reaction's moment come? "near": someone walked in from outside its reach. d: distances in px */
export const cameNear = (before, after, range, grid) => { const reach = range * grid + grid / 2; return after <= reach && before > reach; };
