import { isPlainObject } from "../deep.mjs";

/**
 * Board journals (board 99, owner 2026-11-29). Pure. A bulletin board: things pinned anywhere, turned, strung together.
 * flag journal.board = {
 *   bg: "cork" | "wood" | "slate" | "image", bgImg, pin: "pin" | "tape" | "none", strings: bool, edit: "gm" | "all",
 *   things: [{ id, kind: "journal" | "quest" | "image" | "note" | "item" | "skill", uuid, src, text, x, y, rot, take, hidden }],
 *   links: [{ a, b }]   (red strings between two things)
 * }
 * x, y: the thing's centre on a 1200 × 750 board. take: "look" (open it only) | "take" (a journal becomes readable to
 * that player, an item goes to their inventory and leaves the board, a skill is learned). Later things lie on top.
 */
export const BOARD_W = 1200;
export const BOARD_H = 750;
export const BOARD_BGS = Object.freeze(["cork", "wood", "slate", "image"]);
export const BOARD_PINS = Object.freeze(["pin", "tape", "none"]);
export const THING_KINDS = Object.freeze(["journal", "quest", "image", "note", "item", "skill"]);
export const BOARD_LIMITS = Object.freeze({ things: 150, links: 200, text: 400 });
const ID = /^[A-Za-z0-9]{1,24}$/;
const str = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");
const clamp = (v, lo, hi, d) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

export function readThing(t) {
  if (!isPlainObject(t) || !ID.test(t.id ?? "") || !THING_KINDS.includes(t.kind)) return null;
  return {
    id: t.id, kind: t.kind, uuid: str(t.uuid, 300), src: str(t.src, 500), text: str(t.text, BOARD_LIMITS.text),
    x: clamp(t.x, 0, BOARD_W, BOARD_W / 2), y: clamp(t.y, 0, BOARD_H, BOARD_H / 2), rot: Math.round(clamp(t.rot, -180, 180, 0)),
    take: t.take === "take" ? "take" : "look", hidden: t.hidden === true
  };
}

export function readBoard(raw) {
  const b = isPlainObject(raw) ? raw : {};
  const things = (Array.isArray(b.things) ? b.things : []).map(readThing).filter(Boolean).slice(0, BOARD_LIMITS.things);
  const ids = new Set(things.map((t) => t.id));
  const links = (Array.isArray(b.links) ? b.links : []).filter((l) => isPlainObject(l) && ids.has(l.a) && ids.has(l.b) && l.a !== l.b).slice(0, BOARD_LIMITS.links).map((l) => ({ a: l.a, b: l.b }));
  return {
    bg: BOARD_BGS.includes(b.bg) ? b.bg : "cork", bgImg: str(b.bgImg, 500), pin: BOARD_PINS.includes(b.pin) ? b.pin : "pin",
    strings: b.strings !== false, edit: b.edit === "all" ? "all" : "gm", things, links
  };
}

/** Board edits. op: { kind, ... } → next board */
export function boardEdit(b, op) {
  const things = b.things;
  switch (op.kind) {
    case "add": {
      if (things.length >= BOARD_LIMITS.things) return b;
      const t = readThing({ ...op.thing, rot: op.thing.rot ?? Math.round((op.random ?? 0.5) * 10 - 5) });
      return t ? { ...b, things: [...things, t] } : b;
    }
    case "move": return { ...b, things: things.map((t) => (t.id === op.id ? { ...t, x: clamp(op.x, 0, BOARD_W, t.x), y: clamp(op.y, 0, BOARD_H, t.y) } : t)) };
    case "turn": return { ...b, things: things.map((t) => (t.id === op.id ? { ...t, rot: Math.round(clamp(op.rot, -180, 180, t.rot)) } : t)) };
    case "set": return { ...b, things: things.map((t) => (t.id === op.id ? readThing({ ...t, ...op.patch }) ?? t : t)) };
    case "front": {
      const t = things.find((x) => x.id === op.id);
      return t ? { ...b, things: [...things.filter((x) => x.id !== op.id), t] } : b;
    }
    case "remove": return { ...b, things: things.filter((t) => t.id !== op.id), links: b.links.filter((l) => l.a !== op.id && l.b !== op.id) };
    case "link": {
      if (op.a === op.b || !things.some((t) => t.id === op.a) || !things.some((t) => t.id === op.b)) return b;
      const has = b.links.some((l) => (l.a === op.a && l.b === op.b) || (l.a === op.b && l.b === op.a));
      return { ...b, links: has ? b.links.filter((l) => !((l.a === op.a && l.b === op.b) || (l.a === op.b && l.b === op.a))) : [...b.links, { a: op.a, b: op.b }].slice(0, BOARD_LIMITS.links) };
    }
    case "settings": {
      const p = op.patch ?? {};
      return readBoard({ ...b, ...p, things: b.things, links: b.links });
    }
    default: return b;
  }
}

/** What a viewer sees: players lose hidden things and the strings that touch them. */
export function boardView(b, isGM) {
  if (isGM) return b;
  const things = b.things.filter((t) => !t.hidden);
  const ids = new Set(things.map((t) => t.id));
  return { ...b, things, links: b.links.filter((l) => ids.has(l.a) && ids.has(l.b)) };
}

/** The angle (degrees) of the pointer around a thing's centre, for turning it by its corner. */
export const angleAt = (cx, cy, px, py) => Math.round((Math.atan2(py - cy, px - cx) * 180) / Math.PI);

/**
 * A player's change to a collaborative board: only the pinned things and strings change; the GM's settings and
 * hidden things stay as they were. → next board
 */
export function mergePlayerEdit(current, proposed) {
  const p = readBoard(proposed);
  const hidden = current.things.filter((t) => t.hidden);
  const visible = p.things.filter((t) => !t.hidden && !hidden.some((h) => h.id === t.id));
  return readBoard({ ...current, things: [...hidden, ...visible], links: p.links });
}
