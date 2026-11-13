/**
 * Looks (board 43, owner 2026-11-13). Pure.
 * flag `looks` on an actor = { schemaVersion, worn: cardId | null, cards: [card] }
 * card = { id, name, token: image path, art: image path (full body: sheet portrait, combat carousel), anim }
 * Switching to a look sets the token picture and the full-body picture, and plays the look's animation on the map.
 */
import { isPlainObject } from "../deep.mjs";

export const LOOKS_VERSION = 1;
export const LOOK_LIMITS = Object.freeze({ cards: 24, name: 40 });
export const ANIMS = Object.freeze(["fade", "flip", "spin", "pop", "shrink", "flash", "rise", "drop", "glitch", "swirl"]);
export const DEFAULT_ANIM = "pop";
export const ANIM_MS = 650;

const ID = /^[A-Za-z0-9_-]{1,32}$/;
const path = (v) => (typeof v === "string" && v.length <= 500 && !/(^|[\\/])\.\.([\\/]|$)/.test(v) && !/^[a-z][a-z0-9+.-]*:/i.test(v) ? v : "");

/** A stored card, cleaned; null when it cannot be read. */
export function readCard(c) {
  if (!isPlainObject(c) || !ID.test(c.id ?? "")) return null;
  return {
    id: c.id,
    name: (typeof c.name === "string" && c.name.trim() ? c.name.trim() : "Look").slice(0, LOOK_LIMITS.name),
    token: path(c.token), art: path(c.art),
    anim: ANIMS.includes(c.anim) ? c.anim : DEFAULT_ANIM
  };
}

/** The actor's looks (ADR 0001: anything unreadable is left out, never misread). */
export function readLooks(flag) {
  if (!isPlainObject(flag) || flag.schemaVersion !== LOOKS_VERSION || !Array.isArray(flag.cards)) return { schemaVersion: LOOKS_VERSION, worn: null, cards: [] };
  const cards = flag.cards.map(readCard).filter(Boolean).slice(0, LOOK_LIMITS.cards);
  const worn = cards.some((c) => c.id === flag.worn) ? flag.worn : null;
  return { schemaVersion: LOOKS_VERSION, worn, cards };
}

/**
 * One change to the looks. a: { type: "add", id, name, token, art } | { type: "duplicate", from, id }
 *   | { type: "remove", id } | { type: "set", id, field: "name" | "token" | "art" | "anim", value } | { type: "wear", id }
 * → { ok, looks } | { ok: false, reason }
 */
export function applyLook(flag, a) {
  const l = readLooks(flag);
  const cards = l.cards.map((c) => ({ ...c }));
  const find = (id) => cards.find((c) => c.id === id);
  switch (a.type) {
    case "add": {
      if (cards.length >= LOOK_LIMITS.cards) return { ok: false, reason: "full" };
      if (!ID.test(a.id ?? "") || find(a.id)) return { ok: false, reason: "bad-id" };
      cards.push(readCard({ id: a.id, name: a.name, token: a.token, art: a.art, anim: a.anim }));
      return { ok: true, looks: { ...l, cards } };
    }
    case "duplicate": {
      const from = find(a.from);
      if (!from) return { ok: false, reason: "missing" };
      if (cards.length >= LOOK_LIMITS.cards) return { ok: false, reason: "full" };
      if (!ID.test(a.id ?? "") || find(a.id)) return { ok: false, reason: "bad-id" };
      cards.splice(cards.indexOf(from) + 1, 0, { ...from, id: a.id, name: `${from.name} (2)`.slice(0, LOOK_LIMITS.name) });
      return { ok: true, looks: { ...l, cards } };
    }
    case "remove": {
      if (!find(a.id)) return { ok: false, reason: "missing" };
      return { ok: true, looks: { ...l, worn: l.worn === a.id ? null : l.worn, cards: cards.filter((c) => c.id !== a.id) } };
    }
    case "set": {
      const c = find(a.id);
      if (!c || !["name", "token", "art", "anim"].includes(a.field)) return { ok: false, reason: "missing" };
      const next = readCard({ ...c, [a.field]: a.value });
      if (a.field === "anim" && next.anim !== a.value) return { ok: false, reason: "bad-anim" };
      Object.assign(c, next);
      return { ok: true, looks: { ...l, cards } };
    }
    case "wear": {
      if (!find(a.id)) return { ok: false, reason: "missing" };
      return { ok: true, looks: { ...l, worn: a.id } };
    }
    default: return { ok: false, reason: "unknown" };
  }
}

const easeOut = (t) => 1 - (1 - t) ** 3;
const easeOutBack = (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;
const bounce = (t) => {
  const n = 7.5625;
  const d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
  if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
  return n * (t -= 2.625 / d) * t + 0.984375;
};

/**
 * The token's state at time t (0 → 1) of the reveal after the picture changed. Multipliers and offsets on top of the
 * token's own look: { alpha, sx, sy, rot (radians), dy (token heights), flash (0..1 white) }. At t = 1 it is the
 * token as it is (all neutral).
 */
export function animFrame(anim, t) {
  const p = Math.max(0, Math.min(1, t));
  const f = { alpha: 1, sx: 1, sy: 1, rot: 0, dy: 0, flash: 0 };
  const e = easeOut(p);
  switch (anim) {
    case "fade": f.alpha = e; break;
    case "flip": f.sx = Math.max(0.02, Math.abs(Math.cos((1 - e) * Math.PI / 2))); break;
    case "spin": f.rot = (1 - e) * Math.PI * 2; f.alpha = Math.min(1, p * 3); break;
    case "pop": { const s = easeOutBack(p); f.sx = s; f.sy = s; f.alpha = Math.min(1, p * 4); break; }
    case "shrink": { const s = p < 0.5 ? 1 - p : p; f.sx = s; f.sy = s; break; }
    case "flash": f.flash = 1 - e; break;
    case "rise": f.dy = 0.5 * (1 - e); f.alpha = e; break;
    case "drop": f.dy = -0.8 * (1 - bounce(p)); f.alpha = Math.min(1, p * 4); break;
    case "glitch": {
      const on = p < 0.85 && Math.floor(p * 14) % 2 === 0;
      f.alpha = on ? 0.35 : 1;
      f.sx = on ? 1.08 : 1;
      f.rot = p < 0.85 ? (Math.floor(p * 20) % 3 - 1) * 0.06 : 0;
      break;
    }
    case "swirl": { const s = e; f.sx = s; f.sy = s; f.rot = (1 - e) * Math.PI * 1.5; f.alpha = e; break; }
    default: break;
  }
  return f;
}
