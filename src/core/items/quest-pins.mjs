/**
 * Pinned quests (board 70 C), per player: the user flag `questPins`. Pure.
 * { schemaVersion: 1, pins: [{ item, evo, quest, x?, y? }], dock: { x, y, collapsed } }
 *   A pin without x/y sits in the stack (the dock); one with x/y was pulled out and sits alone there.
 *   Positions are in screen pixels; null dock position = the default place (left of the sidebar, near the top).
 */
import { isPlainObject } from "../deep.mjs";

export const PINS_VERSION = 1;
export const PIN_LIMIT = 12;
const num = (v) => (Number.isFinite(v) ? Math.round(v) : null);
export const pinKey = (p) => `${p.item}|${p.evo}|${p.quest}`;

export function readPins(flag) {
  const out = { schemaVersion: PINS_VERSION, pins: [], dock: { x: null, y: null, collapsed: false } };
  if (!isPlainObject(flag) || flag.schemaVersion !== PINS_VERSION) return out;
  const seen = new Set();
  for (const p of Array.isArray(flag.pins) ? flag.pins : []) {
    if (!isPlainObject(p) || typeof p.item !== "string" || typeof p.evo !== "string" || typeof p.quest !== "string") continue;
    const pin = { item: p.item, evo: p.evo, quest: p.quest };
    if (num(p.x) !== null && num(p.y) !== null) Object.assign(pin, { x: num(p.x), y: num(p.y) });
    if (seen.has(pinKey(pin)) || out.pins.length >= PIN_LIMIT) continue;
    seen.add(pinKey(pin));
    out.pins.push(pin);
  }
  if (isPlainObject(flag.dock)) out.dock = { x: num(flag.dock.x), y: num(flag.dock.y), collapsed: flag.dock.collapsed === true };
  return out;
}

const same = (a, b) => a.item === b.item && a.evo === b.evo && a.quest === b.quest;
const clone = (s) => ({ ...s, pins: s.pins.map((p) => ({ ...p })), dock: { ...s.dock } });

/** Pin (to the stack) or unpin. → { ok, state } | { ok: false, reason: "full" } */
export function togglePin(state, target) {
  const s = clone(state);
  if (s.pins.some((p) => same(p, target))) return { ok: true, state: { ...s, pins: s.pins.filter((p) => !same(p, target)) }, pinned: false };
  if (s.pins.length >= PIN_LIMIT) return { ok: false, reason: "full" };
  s.pins.push({ item: target.item, evo: target.evo, quest: target.quest });
  return { ok: true, state: s, pinned: true };
}
/** Pull one card out of the stack to (x, y), move a loose card, or put it back in the stack (x = null). */
export function placePin(state, target, x, y) {
  const s = clone(state);
  s.pins = s.pins.map((p) => {
    if (!same(p, target)) return p;
    const { x: _x, y: _y, ...rest } = p;
    return num(x) === null || num(y) === null ? rest : { ...rest, x: num(x), y: num(y) };
  });
  return s;
}
export const moveDock = (state, x, y) => ({ ...clone(state), dock: { ...state.dock, x: num(x), y: num(y) } });
export const collapseDock = (state, collapsed) => ({ ...clone(state), dock: { ...state.dock, collapsed: Boolean(collapsed) } });
/** Pins whose item or quest no longer exists are dropped (exists(pin) → bool). */
export const prunePins = (state, exists) => ({ ...clone(state), pins: state.pins.filter(exists) });

/** Keeps a box of w × h inside a view of vw × vh (8 px margin). */
export function clampTo(x, y, w, h, vw, vh) {
  const m = 8;
  return { x: Math.max(m, Math.min(vw - w - m, x)), y: Math.max(m, Math.min(vh - h - m, y)) };
}
