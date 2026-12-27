/**
 * Looks (board 43, owner 2026-11-13). Pure.
 * flag `looks` on an actor = { schemaVersion, worn: cardId | null, cards: [card] }
 * card = { id, name, token: image path, art: image path (full body: sheet portrait, combat carousel), anim,
 *          show: image path (boss showcase, a see-through PNG), fit: { x, y, scale, rot } (showcase placement), subtitle,
 *          charName: the character's name while worn ("" keeps the name; owner 2026-11-14) }
 * Switching to a look sets the token picture and the full-body picture, and plays the look's animation on the map.
 */
import { isPlainObject } from "../deep.mjs";
import { readTrack, TRACK_VERSION } from "../sound/tracks.mjs";
import { thumbOf } from "../items/thumb.mjs";
import { readStamp } from "../tokens/stamp.mjs";
import { SWAP_MS } from "./swap-shaders.mjs";
import { EXTRA_FIELDS, readBody, readExtras, readSongs } from "./worn.mjs";

export const LOOKS_VERSION = 1;
export const LOOK_LIMITS = Object.freeze({ cards: 24, name: 40 });
export const ANIMS = Object.freeze(["fade", "flip", "spin", "pop", "shrink", "flash", "rise", "drop", "glitch", "swirl", ...Object.keys(SWAP_MS)]);
export const DEFAULT_ANIM = "pop";
export const ANIM_MS = 650;
/** Showcase placement (owner 2026-11-14): offset in % of the screen, size in %, turn in degrees. */
export const FIT_LIMITS = Object.freeze({ x: [-50, 50], y: [-50, 50], scale: [30, 250], rot: [-45, 45] });
export const DEFAULT_FIT = Object.freeze({ x: 0, y: 0, scale: 100, rot: 0 });
export const SUBTITLE_MAX = 60;
export const CHAR_NAME_MAX = 120;

const ID = /^[A-Za-z0-9_-]{1,32}$/;
/** A showcase placement, each number clamped to its range; anything unreadable is the default. */
export function readFit(f) {
  const out = { ...DEFAULT_FIT };
  if (!isPlainObject(f)) return out;
  for (const [k, [lo, hi]] of Object.entries(FIT_LIMITS)) {
    if (typeof f[k] === "number" && Number.isFinite(f[k])) out[k] = Math.round(Math.min(hi, Math.max(lo, f[k])) * 10) / 10;
  }
  return out;
}

const path = (v) => (typeof v === "string" && v.length <= 500 && !/(^|[\\/])\.\.([\\/]|$)/.test(v) && !/^[a-z][a-z0-9+.-]*:/i.test(v) ? v : "");

/** A stored card, cleaned; null when it cannot be read. */
export function readCard(c) {
  if (!isPlainObject(c) || !ID.test(c.id ?? "")) return null;
  return {
    id: c.id,
    name: (typeof c.name === "string" && c.name.trim() ? c.name.trim() : "Look").slice(0, LOOK_LIMITS.name),
    token: path(c.token), art: path(c.art),
    anim: ANIMS.includes(c.anim) ? c.anim : DEFAULT_ANIM,
    show: path(c.show), fit: readFit(c.fit),
    subtitle: typeof c.subtitle === "string" ? c.subtitle.trim().slice(0, SUBTITLE_MAX) : "",
    charName: typeof c.charName === "string" ? c.charName.trim().slice(0, CHAR_NAME_MAX) : "",
    // Board 92: how the full body sits in the combat banner (zoom, x, y, turn; core/items/thumb), or null (top centre).
    banner: isPlainObject(c.banner) ? thumbOf({ thumb: c.banner }) : null,
    // Owner 2026-12-14: a picture of its own for the combat tracker ("" = the full body), framed by `banner`.
    tracker: path(c.tracker),
    // Owner 2026-12-12: how this look's token was stamped (core/tokens/stamp), or null.
    stamp: readStamp(c.stamp),
    ...readExtras(c)
  };
}

/** The actor's looks (ADR 0001: anything unreadable is left out, never misread). */
/**
 * The character's own look (owner 2026-12-02: wearing a look overwrote the actor's token, portrait and name with no
 * way back). Saved just before a look is worn while the character wears its own: { token, art, name, show, fit,
 * subtitle }. Wearing it (ORIGINAL_LOOK) puts them back. null until a look has been worn once.
 */
export const ORIGINAL_LOOK = "__original";
export function readBase(b) {
  if (!isPlainObject(b)) return null;
  const out = { token: path(b.token), art: path(b.art), name: typeof b.name === "string" ? b.name.trim().slice(0, CHAR_NAME_MAX) : "", show: path(b.show), fit: readFit(b.fit), tname: typeof b.tname === "string" ? b.tname.trim().slice(0, CHAR_NAME_MAX) : "", body: readBody(b.body), subtitle: typeof b.subtitle === "string" ? b.subtitle.trim().slice(0, SUBTITLE_MAX) : "" };
  return out.token || out.art || out.name ? out : null;
}

export function readLooks(flag) {
  if (!isPlainObject(flag) || flag.schemaVersion !== LOOKS_VERSION || !Array.isArray(flag.cards)) return { schemaVersion: LOOKS_VERSION, worn: null, cards: [], base: null, own: readSongs(null), auto: null, since: 0 };
  const cards = flag.cards.map(readCard).filter(Boolean).slice(0, LOOK_LIMITS.cards);
  const worn = cards.some((c) => c.id === flag.worn) ? flag.worn : null;
  const has = (id) => id === null || cards.some((c) => c.id === id);
  const auto = isPlainObject(flag.auto) && cards.some((c) => c.id === flag.auto.id) ? { id: flag.auto.id, back: has(flag.auto.back ?? null) ? flag.auto.back ?? null : null } : null;
  return { schemaVersion: LOOKS_VERSION, worn, cards, base: readBase(flag.base), own: readSongs(flag.own), auto, since: Number.isFinite(flag.since) ? flag.since : 0 };
}

/**
 * One change to the looks. a: { type: "add", id, name, token, art } | { type: "duplicate", from, id }
 *   | { type: "remove", id } | { type: "set", id, field: "name" | "token" | "art" | "anim" | "show" | "subtitle" | "charName", value }
 *   | { type: "fit", id, value: { x, y, scale, rot } } | { type: "pictures", id, value: { token?, art?, show? } } | { type: "wear", id }
 * → { ok, looks } | { ok: false, reason }
 */
/** A change made by hand while a look came on by itself: that is the one to go back to, too. */
const changed = (l, a, id) => ({ since: a.at ?? l.since, auto: a.auto !== undefined ? a.auto : l.auto ? { ...l.auto, back: id } : null });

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
      if (!c || !["name", "token", "art", "anim", "show", "subtitle", "charName", "tracker", ...EXTRA_FIELDS].includes(a.field)) return { ok: false, reason: "missing" };
      const next = readCard({ ...c, [a.field]: a.value });
      if (a.field === "anim" && next.anim !== a.value) return { ok: false, reason: "bad-anim" };
      Object.assign(c, next);
      return { ok: true, looks: { ...l, cards } };
    }
    case "pictures": {
      // Several pictures at once (several picked together, or two swapped by dragging): one write.
      const c = find(a.id);
      if (!c || !isPlainObject(a.value)) return { ok: false, reason: "missing" };
      const pick = Object.fromEntries(["token", "art", "show"].filter((k) => typeof a.value[k] === "string").map((k) => [k, a.value[k]]));
      Object.assign(c, readCard({ ...c, ...pick }));
      return { ok: true, looks: { ...l, cards } };
    }
    case "fit": {
      const c = find(a.id);
      if (!c) return { ok: false, reason: "missing" };
      c.fit = readFit(a.value);
      return { ok: true, looks: { ...l, cards } };
    }
    case "banner": {
      const c = find(a.id);
      if (!c) return { ok: false, reason: "missing" };
      c.banner = isPlainObject(a.value) ? thumbOf({ thumb: a.value }) : null;
      return { ok: true, looks: { ...l, cards } };
    }
    case "stamp": {
      // The token stamper saved this look's token: the stamp, and the picture it made.
      const c = find(a.id);
      const st = readStamp(a.value);
      if (!c || !st?.token) return { ok: false, reason: "missing" };
      Object.assign(c, { stamp: st, token: st.token });
      return { ok: true, looks: { ...l, cards } };
    }
    case "wear": {
      if (!find(a.id)) return { ok: false, reason: "missing" };
      return { ok: true, looks: { ...l, worn: a.id, ...changed(l, a, a.id) } };
    }
    case "auto": return { ok: true, looks: { ...l, auto: a.auto ?? null } };
    case "own": return { ok: true, looks: { ...l, own: readSongs({ ...l.own, ...a.value }) } };
    case "move": {
      // The looks in a new order (dragged in the strip); one left out keeps its place at the end.
      const order = Array.isArray(a.order) ? a.order : [];
      const at = (c) => { const i = order.indexOf(c.id); return i < 0 ? order.length : i; };
      return { ok: true, looks: { ...l, cards: cards.sort((x, y) => at(x) - at(y)) } };
    }
    case "copy": {
      // Looks copied from another creature. Links to that creature's own items mean nothing here.
      const room = LOOK_LIMITS.cards - cards.length;
      const add = (Array.isArray(a.cards) ? a.cards : []).map(readCard).filter(Boolean).slice(0, room).map((c, i) => ({ ...c, id: a.ids?.[i] ?? c.id, when: { ...c.when, forms: [], item: "" } })).filter((c) => ID.test(c.id) && !find(c.id));
      return add.length ? { ok: true, looks: { ...l, cards: [...cards, ...add] } } : { ok: false, reason: room > 0 ? "missing" : "full" };
    }
    case "base": {
      // Owner 2026-12-02: the character's own look, saved before a look replaces it.
      const base = readBase(a.value);
      return base ? { ok: true, looks: { ...l, base } } : { ok: false, reason: "empty" };
    }
    case "wearBase": {
      if (!l.base) return { ok: false, reason: "no-original" };
      return { ok: true, looks: { ...l, worn: null, ...changed(l, a, null) } };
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

/**
 * The character's showcase (owner 2026-11-14), beside its full body and token pictures. Actor flag `showcase` =
 * { schemaVersion, img, fit, subtitle, music, duck, after }. Wearing a look that has a showcase picture copies it here.
 * music (board 58 A) = a part of a file or a YouTube video: { source, path | videoId, name, start, end, fadeIn, fadeOut,
 *   volume, repeat, thumb, duration } or null. duck: what the playlists do meanwhile ("quiet" | "stop" | "keep");
 * after: "back" (ends with the boss's first turn) | "keep" (goes on until the combat ends).
 */
export const ACTOR_SHOWCASE_VERSION = 1;
export const SHOWCASE_DUCK = Object.freeze(["quiet", "stop", "keep"]);
export const SHOWCASE_AFTER = Object.freeze(["back", "keep"]);

/** A music file: a Foundry data path, or an https link (The Forge, S3). */
const musicPath = (p) => (typeof p === "string" && p.length <= 500 && !/^\s|[<>"]|^javascript:/i.test(p) && (/^https:\/\//i.test(p) || path(p)) ? (path(p) || p) : "");

/** The showcase music, cleaned (null when there is none or it is broken). */
export function readShowcaseMusic(m) {
  if (!isPlainObject(m)) return null;
  const t = readTrack({ ...m, schemaVersion: TRACK_VERSION });
  if (!t) return null;
  const file = t.source === "file";
  const where = file ? musicPath(m.path) : null;
  if (file && !where) return null;
  return {
    ...t, path: where,
    name: typeof m.name === "string" ? m.name.slice(0, 200) : "",
    volume: Number.isFinite(m.volume) ? Math.max(0, Math.min(1, m.volume)) : 0.5,
    repeat: m.repeat === true
  };
}

export function readActorShowcase(flag) {
  if (!isPlainObject(flag) || flag.schemaVersion !== ACTOR_SHOWCASE_VERSION) return { img: "", fit: { ...DEFAULT_FIT }, subtitle: "", music: null, duck: "quiet", after: "back" };
  return {
    img: path(flag.img), fit: readFit(flag.fit), subtitle: typeof flag.subtitle === "string" ? flag.subtitle.trim().slice(0, SUBTITLE_MAX) : "",
    music: readShowcaseMusic(flag.music),
    duck: SHOWCASE_DUCK.includes(flag.duck) ? flag.duck : "quiet",
    after: SHOWCASE_AFTER.includes(flag.after) ? flag.after : "back"
  };
}

/** The stored flag after a change: patch { img?, fit?, subtitle?, music?, duck?, after? }. */
export function withActorShowcase(flag, patch) {
  const next = { ...readActorShowcase(flag), ...patch, schemaVersion: ACTOR_SHOWCASE_VERSION };
  return { schemaVersion: ACTOR_SHOWCASE_VERSION, ...readActorShowcase(next) };
}

/** What the boss showcase shows: the character's showcase picture (else `fallback`, its full body), placement, subtitle, music. */
export function showcaseOf(flag, fallback = "") {
  const s = readActorShowcase(flag);
  return { img: s.img || fallback, fit: s.fit, subtitle: s.subtitle, music: s.music, duck: s.duck, after: s.after };
}

/**
 * Custom tracker (owner 2026-12-14, Character images): actor flag `tracker` = { schemaVersion, img, banner } — a picture
 * of its own for the combat tracker and how it sits there (core/items/thumb). An empty img means it is off.
 */
export const TRACKER_VERSION = 1;
export function readTracker(flag) {
  if (!isPlainObject(flag) || flag.schemaVersion !== TRACKER_VERSION) return { img: "", banner: null };
  return { img: path(flag.img), banner: isPlainObject(flag.banner) ? thumbOf({ thumb: flag.banner }) : null };
}
export const withTracker = (img, banner) => ({ schemaVersion: TRACKER_VERSION, img: path(img), banner: isPlainObject(banner) ? thumbOf({ thumb: banner }) : null });

/**
 * What the combat tracker shows for an actor: the worn look's own tracker picture (else its full body) with the look's
 * framing; wearing no look, the character's custom tracker picture when one is set. flags: the module's flags.
 * → { img, banner (thumb | null) }
 */
export function trackerOf(flags, actorImg = "") {
  const l = readLooks(flags?.looks);
  const card = l.worn ? l.cards.find((c) => c.id === l.worn) : null;
  if (card) return { img: card.tracker || actorImg, banner: card.banner };
  const t = readTracker(flags?.tracker);
  return t.img ? { img: t.img, banner: t.banner } : { img: actorImg, banner: null };
}
