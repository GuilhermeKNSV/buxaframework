import { isPlainObject } from "../deep.mjs";

/**
 * What a look brings besides its pictures (owner 2026-12-27). Pure.
 * Extra card fields, every one optional ("off" when missing):
 *   size (squares, null = the token's own) · zoom (picture size in %, 100) · flip (mirrored) ·
 *   glow { color, range } | null (light, in the scene's distance) · sfx (a sound file played on the change) ·
 *   songs { turn, theme: PlaylistSound uuid or "", in: "fight" | "always" } ·
 *   when { forms: [itemId], below: { resource, pct } | null, item: itemId | "", fight } (it comes on by itself) ·
 *   pool (new tokens may start with it, at random)
 * The looks flag also carries `own` (songs of the character's own look), `since` (ms, when the look changed) and
 * `auto` { id, back }: the look that came on by itself, and the one to go back to.
 */
export const SIZE = Object.freeze({ min: 0.5, max: 12 });
export const ZOOM = Object.freeze({ min: 25, max: 300 });
export const GLOW = Object.freeze({ max: 500 });
export const THEME_IN = Object.freeze(["fight", "always"]);
export const NO_SONGS = Object.freeze({ turn: "", theme: "", in: "fight" });
export const NO_WHEN = Object.freeze({ forms: [], below: null, item: "", fight: false });

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v) => typeof v === "number" && Number.isFinite(v);
const ID = /^[A-Za-z0-9]{1,40}$/;
const SONG = /^(Compendium\.[\w.-]+\.)?Playlist\.[A-Za-z0-9]{16}\.PlaylistSound\.[A-Za-z0-9]{16}$/;
const song = (v) => (typeof v === "string" && SONG.test(v) ? v : "");
const file = (v) => (typeof v === "string" && v.length <= 500 && !/(^|[\\/])\.\.([\\/]|$)/.test(v) && !/[<>"]/.test(v) && (/^https:\/\//i.test(v) || !/^[a-z][a-z0-9+.-]*:/i.test(v)) ? v.trim() : "");

export function readSongs(s) {
  if (!isPlainObject(s)) return { ...NO_SONGS };
  return { turn: song(s.turn), theme: song(s.theme), in: THEME_IN.includes(s.in) ? s.in : "fight" };
}
export const hasSongs = (s) => Boolean(s?.turn || s?.theme);

export function readWhen(w) {
  if (!isPlainObject(w)) return { ...NO_WHEN, forms: [] };
  const b = w.below;
  return {
    forms: [...new Set((Array.isArray(w.forms) ? w.forms : []).filter((x) => ID.test(x ?? "")))].slice(0, 12),
    below: isPlainObject(b) && typeof b.resource === "string" && b.resource && num(b.pct) ? { resource: b.resource.slice(0, 40), pct: Math.round(clamp(b.pct, 1, 99)) } : null,
    item: ID.test(w.item ?? "") ? w.item : "", fight: w.fight === true
  };
}

/** The extra fields of a stored card, cleaned. */
export function readExtras(c) {
  const g = c.glow;
  return {
    size: num(c.size) ? Math.round(clamp(c.size, SIZE.min, SIZE.max) * 2) / 2 : null,
    zoom: num(c.zoom) ? Math.round(clamp(c.zoom, ZOOM.min, ZOOM.max)) : 100,
    flip: c.flip === true,
    glow: isPlainObject(g) && /^#[0-9a-f]{6}$/i.test(g.color ?? "") && num(g.range) && g.range > 0 ? { color: g.color.toLowerCase(), range: Math.round(clamp(g.range, 1, GLOW.max)) } : null,
    sfx: file(c.sfx), songs: readSongs(c.songs), when: readWhen(c.when), pool: c.pool === true
  };
}
export const EXTRA_FIELDS = Object.freeze(["size", "zoom", "flip", "glow", "sfx", "songs", "when", "pool"]);

/** Whether a look changes the token's body (its size, picture size, side or light). */
export const hasBody = (c) => Boolean(c && (c.size !== null || c.zoom !== 100 || c.flip || c.glow));

/** The token's own body, kept before a look changes it. t: token source · pop: how much its picture file is enlarged. */
export function bodyOf(t, pop = 1) {
  const x = t?.texture ?? {}, l = t?.light ?? {};
  return {
    w: num(t?.width) ? t.width : 1, h: num(t?.height) ? t.height : 1,
    sx: (num(x.scaleX) ? x.scaleX : 1) / pop, sy: (num(x.scaleY) ? x.scaleY : 1) / pop,
    light: { bright: num(l.bright) ? l.bright : 0, dim: num(l.dim) ? l.dim : 0, color: l.color ? String(l.color) : null }
  };
}
export function readBody(b) {
  if (!isPlainObject(b) || ![b.w, b.h, b.sx, b.sy].every(num) || !isPlainObject(b.light)) return null;
  return { w: b.w, h: b.h, sx: b.sx, sy: b.sy, light: { bright: num(b.light.bright) ? b.light.bright : 0, dim: num(b.light.dim) ? b.light.dim : 0, color: typeof b.light.color === "string" ? b.light.color : null } };
}

/**
 * The token changes for a look on top of the token's own body. Null when neither the look nor an earlier one touches it.
 * pop: how much the picture file showing NOW is enlarged (the picture change itself is handled by the token stamper).
 */
export function bodyChanges(card, body, pop = 1) {
  if (!body) return null;
  const k = (card?.zoom ?? 100) / 100 * pop;
  const g = card?.glow;
  return {
    width: card?.size ?? body.w, height: card?.size ?? body.h,
    texture: { scaleX: body.sx * k * (card?.flip ? -1 : 1), scaleY: body.sy * k },
    light: g ? { color: g.color, dim: g.range, bright: Math.round(g.range / 2) } : { ...body.light }
  };
}

/**
 * The look that should be on by itself, or null. Forms first (the newest), then the lowest health mark reached, then a
 * worn item, then a fight.
 * cards: readLooks().cards · facts: { forms: [{ id, look }] oldest first (look: a look's name set on the form),
 *   pct(resourceId) → 0–100 | null, worn(itemId) → bool, fight: bool }
 */
export function autoLook(cards, facts) {
  for (const f of [...facts.forms].reverse()) { const c = lookOfForm(cards, f); if (c) return c.id; }
  const low = cards.filter((c) => { const b = c.when.below, p = b ? facts.pct(b.resource) : null; return p !== null && p < b.pct; }).sort((a, b) => a.when.below.pct - b.when.below.pct)[0];
  if (low) return low.id;
  return (cards.find((c) => c.when.item && facts.worn(c.when.item)) ?? (facts.fight ? cards.find((c) => c.when.fight) : null))?.id ?? null;
}
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** The look a form puts on: the one linked in Looks, else the one its setup names. form: { id, look: name } */
export const lookOfForm = (cards, { id, look = "" }) => cards.find((c) => c.when.forms.includes(id)) ?? (look ? cards.find((c) => same(c.name, look)) : null) ?? null;

/** Any look that can come on by itself? (nothing to check otherwise) */
export const watches = (cards) => cards.some((c) => c.when.forms.length || c.when.below || c.when.item || c.when.fight);

/**
 * What to do now. worn: card id or null (the character's own) · auto: { id, back } | null · want: autoLook()
 * → null | { wear: id | null | undefined (stay), auto }. A look picked by hand during the change stays until it is over.
 */
export function autoPlan({ worn, auto, want }) {
  if (want) {
    if (auto?.id === want) return null;
    if (!auto && worn === want) return null;
    return { wear: worn === want ? undefined : want, auto: { id: want, back: auto ? auto.back : worn } };
  }
  if (!auto) return null;
  return { wear: worn === auto.back ? undefined : auto.back, auto: null };
}

/** The songs of whoever plays: the newest form that brings its own, else the look worn, else the character's own. */
export function songsNow({ forms = [], card = null, own = NO_SONGS }) {
  const f = [...forms].reverse().find(hasSongs);
  return f ?? (hasSongs(card?.songs) ? card.songs : own);
}

/** The theme to play among several creatures: the one acting first, else the look put on last. list: [{ theme, since, acts }] */
export const themeOf = (list) => [...list].filter((x) => x.theme).sort((a, b) => Number(b.acts === true) - Number(a.acts === true) || b.since - a.since)[0]?.theme ?? null;

/** One of the looks marked for new tokens; the plain look counts as one of them. rnd: 0–1 → card id | null */
export function poolPick(cards, rnd) {
  const pool = cards.filter((c) => c.pool);
  return pool.length ? [null, ...pool.map((c) => c.id)][Math.floor(rnd * (pool.length + 1))] ?? null : null;
}
