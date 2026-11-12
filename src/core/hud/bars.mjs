/**
 * Token resource bars: settings and geometry (M8, board 32; spec hotbar-hud R28–R35, R50, R51, I11). Pure.
 * Actor flag resourceHud = { tracked: { [resId]: true }, bars: { [resId]: settings } }; a bar shows when tracked.
 */
import { isPlainObject } from "../deep.mjs";

export const BAR_STYLES = Object.freeze(["sao", "classic", "vertical"]);
export const BAR_SIDES = Object.freeze(["top", "bottom", "left", "right"]);
export const NUMBER_POS = Object.freeze(["inside", "above", "below", "left", "right"]);
export const BAR_VISIBILITY = Object.freeze(["everyone", "owner", "users"]);
const RANGE = { scale: [0.5, 2.5], thickness: [4, 28], opacity: [0.2, 1], x: [-250, 250], y: [-250, 250] };

/** Defaults (R50): SAO on top, value and max, no label; everyone for player characters, owner and GM for NPCs. */
export const defaultBar = (actorType = "character") => ({
  style: "sao", side: "top", value: true, max: true, label: false, numberPos: "inside",
  visibility: actorType === "npc" ? "owner" : "everyone", users: [], scale: 1, thickness: 11, opacity: 0.96, x: 0, y: 0
});

const num = (v, [lo, hi], d) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

/** One resource's settings, filled and clamped (never throws). Vertical bars sit left or right (R34). */
export function readBar(raw, actorType) {
  const d = defaultBar(actorType);
  if (!isPlainObject(raw)) return d;
  const out = {
    style: BAR_STYLES.includes(raw.style) ? raw.style : d.style,
    side: BAR_SIDES.includes(raw.side) ? raw.side : d.side,
    value: raw.value !== false, max: raw.max !== false, label: raw.label === true,
    numberPos: NUMBER_POS.includes(raw.numberPos) ? raw.numberPos : d.numberPos,
    visibility: BAR_VISIBILITY.includes(raw.visibility) ? raw.visibility : d.visibility,
    users: Array.isArray(raw.users) ? raw.users.filter((u) => typeof u === "string").slice(0, 100) : [],
    scale: num(raw.scale, RANGE.scale, d.scale), thickness: num(raw.thickness, RANGE.thickness, d.thickness),
    opacity: num(raw.opacity, RANGE.opacity, d.opacity), x: num(raw.x, RANGE.x, 0), y: num(raw.y, RANGE.y, 0)
  };
  if (out.style === "vertical" && (out.side === "top" || out.side === "bottom")) out.side = "right";
  return out;
}

/** Who sees a bar (R31): the GM always; then the setting. */
export function canSeeBar(bar, { isGM, isOwner, userId }) {
  if (isGM) return true;
  if (bar.visibility === "everyone") return true;
  if (bar.visibility === "owner") return isOwner;
  return isOwner || bar.users.includes(userId);
}

/**
 * Where each bar goes on a token of w × h pixels (I11: a pure function). Bars on one side stack outward (R51).
 * list: [{ id, pct, bar }] → [{ id, x, y, w, h, vertical, slant, fill }]
 */
export function layoutBars(w, h, list) {
  const GAP = 3;
  const used = { top: 0, bottom: 0, left: 0, right: 0 };
  return list.map(({ id, pct, bar }) => {
    const t = Math.round(bar.thickness * bar.scale);
    const vertical = bar.style === "vertical";
    const fill = Math.max(0, Math.min(1, pct));
    let g;
    if (vertical) {
      const off = used[bar.side] + GAP;
      used[bar.side] += t + GAP;
      g = { x: bar.side === "left" ? -off - t : w + off, y: 0, w: t, h };
    } else {
      const len = Math.round(w * Math.min(1.2, bar.scale));
      const x = (w - len) / 2;
      const off = used[bar.side] + GAP;
      used[bar.side] += t + GAP;
      if (bar.side === "top") g = { x, y: -off - t, w: len, h: t };
      else if (bar.side === "bottom") g = { x, y: h + off, w: len, h: t };
      else if (bar.side === "left") g = { x: -off - len, y: h / 2 - t / 2, w: len, h: t };
      else g = { x: w + off, y: h / 2 - t / 2, w: len, h: t };
    }
    return { id, ...g, x: g.x + bar.x, y: g.y + bar.y, vertical, slant: bar.style === "sao" ? Math.round(t * 0.6) : 0, fill };
  });
}

/** The number text (R35): value, "/ max", label. */
export function barText(r, bar) {
  const parts = [];
  if (bar.label) parts.push(r.label);
  if (bar.value && bar.max) parts.push(`${r.value} / ${r.max}`);
  else if (bar.value) parts.push(String(r.value));
  else if (bar.max) parts.push(String(r.max));
  return parts.join(" ");
}
