/**
 * Token stamper (owner 2026-12-12). Pure.
 *
 * A stamp is how a round token is made from a picture: where the picture sits (zoom, x, y, turn), the ring around it
 * (one of Buxa's own styles, recoloured, or a custom border picture) and the background behind it. It is kept on the
 * actor (flag `tokenStamp`) or on a look (card.stamp) so it can be opened again and changed.
 *   stamp = { schemaVersion, src, zoom, x, y, rot, group, border, borderImg, color, opacity, bg, bgColor, bgOpacity,
 *             token (the saved PNG), face (the same picture without ring: the sheet portrait),
 *             pop (owner 2026-12-13, a "3D" token: a shape around part of the picture, drawn again over the ring) }
 *   rarity (owner 2026-12-23): the ring wears this rarity's material instead of a colour, or null; moves: the material is
 *   alive on the map (false: a still picture).
 * color / bgColor null: the group's colour. group null: the group of the actor's kind (module settings).
 */
import { isPlainObject } from "../deep.mjs";
import { RING_SHARE as RING } from "./ring-tools.mjs";
import { cleanRarity, RARITY_HEX } from "../rarity.mjs";

export const STAMP_VERSION = 1;
export const GROUPS_VERSION = 1;
/** Ring width as a share of the token's width, measured on the owner's sample tokens (20 px of 256). */
export { RING_SHARE as RING } from "./ring-tools.mjs";
/** The picture reaches a little under the ring so no gap shows between them. */
export const UNDER = 0.012;
export const TOKEN_PX = 512;
export const FACE_PX = 320;
export const STAMP_LIMITS = Object.freeze({ zoom: [20, 400], x: [-100, 100], y: [-100, 100], rot: [-180, 180], opacity: [0, 100], bgOpacity: [0, 100] });
/**
 * Picture rings: the Token Stamp borders by RollAdvantage (CC BY 4.0, assets/tokens/borders/LICENSE.txt). ring: the
 * ring's width as a share of the picture's width, measured on each file (where its inside edge turns see-through).
 */
export const PICTURE_BORDERS = Object.freeze({ silver: 16 / 260, pearl: 27 / 260, bronze: 21 / 256, steel: 21 / 256 });
export const isPictureBorder = (id) => Object.hasOwn(PICTURE_BORDERS, id ?? "");
export const borderPicture = (id) => (isPictureBorder(id) ? `modules/buxaframework/assets/tokens/borders/${id}.png` : "");
/** A picture ring's colour: its own metal (no tint). */
export const NATURAL = "natural";
export const BORDERS = Object.freeze(["silver", "pearl", "bronze", "steel", "classic", "flat", "double", "studded", "notched", "thorny", "gem", "braided",
  "runes", "chain", "scales", "circuit", "filigree", "moons", "clockwork", "eyes", "brush", "fangs", "briar",
  "wings", "horns", "crown", "swords", "flames", "crystal", "bones", "tentacles", "thunder", "laurel", "sun", "frost", "serpent", "none"]);
/** Borders with something standing out past the token (rings-grand.mjs): saved with room around the ring. */
export const GRAND_BORDERS = Object.freeze(["wings", "horns", "crown", "swords", "flames", "crystal", "bones", "tentacles", "thunder", "laurel", "sun", "frost", "serpent"]);
export const isGrand = (id) => GRAND_BORDERS.includes(id);
export const BACKS = Object.freeze(["solid", "glow", "rays", "dots", "stripes", "none"]);
/** Where the token picture comes from (module setting `tokenImageMode`). */
export const TOKEN_MODES = Object.freeze(["body", "own", "single"]);
export const ACTOR_KINDS = Object.freeze(["player", "npc", "mob", "boss", "summon"]);

const HEX = /^#[0-9a-fA-F]{6}$/;
const GROUP_ID = /^[a-z0-9-]{1,24}$/;
export const isHex = (v) => HEX.test(v ?? "");
const path = (v) => (typeof v === "string" && v.length <= 500 && !/(^|[\\/])\.\.([\\/]|$)/.test(v) && !/^(javascript|data|blob|vbscript):/i.test(v) ? v.trim() : "");
const num = (v, [lo, hi], d) => (typeof v === "number" && Number.isFinite(v) ? Math.round(Math.min(hi, Math.max(lo, v)) * 10) / 10 : d);

export const DEFAULT_STAMP = Object.freeze({
  schemaVersion: STAMP_VERSION, src: "", zoom: 100, x: 0, y: 0, rot: 0, group: null,
  border: "steel", borderImg: "", color: null, rarity: null, moves: true, opacity: 100, bg: "glow", bgColor: null, bgOpacity: 100, token: "", face: "", pop: []
});

/**
 * Pop out (owner 2026-12-13: "select a part of the image and just that part goes over the token border"; later "drawn
 * in multiple places" and "a pen and an eraser"): a list of marks, in the order they were made, on the picture (points
 * are [u, v], 0–1 of its width and height, so they follow the picture when it is moved, zoomed or turned):
 *   { k: "shape", pts }        a closed shape (3+ points), popped out
 *   { k: "pen", w, pts }       a brush stroke w wide (share of the picture's width), popped out
 *   { k: "erase", w, pts }     a brush stroke that takes popped-out parts away again
 * Older pop-outs (one shape [[u, v], …], or a list of shapes) read as shapes.
 */
export const POP_MAX = 800;
export const POP_ITEMS = 40;
export const POP_POINTS = 6000;
export const POP_SHAPES = POP_ITEMS;
const POP_KINDS = ["shape", "pen", "erase"];
function readPts(v, min) {
  if (!Array.isArray(v) || v.length < min) return null;
  const pts = [];
  for (const p of v.slice(0, POP_MAX)) {
    if (!Array.isArray(p) || p.length !== 2 || !p.every((n) => typeof n === "number" && Number.isFinite(n))) return null;
    pts.push([Math.round(Math.min(1.5, Math.max(-0.5, p[0])) * 1e4) / 1e4, Math.round(Math.min(1.5, Math.max(-0.5, p[1])) * 1e4) / 1e4]);
  }
  return pts;
}
function readMark(v) {
  if (Array.isArray(v)) { const pts = readPts(v, 3); return pts ? { k: "shape", pts } : null; }
  if (!isPlainObject(v) || !POP_KINDS.includes(v.k)) return null;
  const pts = readPts(v.pts, v.k === "shape" ? 3 : 1);
  if (!pts) return null;
  if (v.k === "shape") return { k: "shape", pts };
  const w = typeof v.w === "number" && Number.isFinite(v.w) ? Math.round(Math.min(0.5, Math.max(0.002, v.w)) * 1e4) / 1e4 : 0.04;
  return { k: v.k, w, pts };
}
export function readPop(v) {
  if (!Array.isArray(v) || !v.length) return [];
  if (typeof v[0]?.[0] === "number") { const one = readMark(v); return one ? [one] : []; }
  const out = [];
  let n = 0;
  for (const m of v.slice(-POP_ITEMS).map(readMark)) {
    if (!m || n + m.pts.length > POP_POINTS) continue;
    n += m.pts.length;
    out.push(m);
  }
  return out;
}

const readRarity = (r) => cleanRarity(r);

/** A stored stamp, cleaned (ADR 0001: anything unreadable is the default, never misread); null when there is none. */
export function readStamp(s) {
  if (!isPlainObject(s) || s.schemaVersion !== STAMP_VERSION) return null;
  const d = DEFAULT_STAMP;
  return {
    schemaVersion: STAMP_VERSION, src: path(s.src),
    zoom: num(s.zoom, STAMP_LIMITS.zoom, d.zoom), x: num(s.x, STAMP_LIMITS.x, 0), y: num(s.y, STAMP_LIMITS.y, 0), rot: num(s.rot, STAMP_LIMITS.rot, 0),
    group: typeof s.group === "string" && GROUP_ID.test(s.group) ? s.group : null,
    border: BORDERS.includes(s.border) || (s.border === "custom" && path(s.borderImg)) ? s.border : d.border,
    borderImg: path(s.borderImg), color: isHex(s.color) ? s.color.toLowerCase() : s.color === NATURAL ? NATURAL : null, rarity: readRarity(s.rarity), moves: s.moves !== false, opacity: num(s.opacity, STAMP_LIMITS.opacity, 100),
    bg: BACKS.includes(s.bg) ? s.bg : d.bg, bgColor: isHex(s.bgColor) ? s.bgColor.toLowerCase() : null, bgOpacity: num(s.bgOpacity, STAMP_LIMITS.bgOpacity, 100),
    token: path(s.token), face: path(s.face), pop: readPop(s.pop)
  };
}

/**
 * The look a group gives a stamp (owner 2026-12-12: a group holds everything the stamper can set): ring, ring picture,
 * natural colour, opacities, background and its own colour. Colours left null follow the group's colour.
 */
export function groupLook(group = null) {
  const g = group ?? {};
  const border = BORDERS.includes(g.border) || (g.border === "custom" && path(g.borderImg)) ? g.border : DEFAULT_STAMP.border;
  return {
    border, borderImg: border === "custom" ? path(g.borderImg) : "", color: g.natural === true && isPictureBorder(border) ? NATURAL : null,
    rarity: readRarity(g.rarity), moves: g.moves !== false, opacity: num(g.opacity, STAMP_LIMITS.opacity, 100), bg: BACKS.includes(g.bg) ? g.bg : DEFAULT_STAMP.bg,
    bgColor: isHex(g.bgColor) ? g.bgColor.toLowerCase() : null, bgOpacity: num(g.bgOpacity, STAMP_LIMITS.bgOpacity, 100)
  };
}

/** A new stamp for a picture, styled by a group (its whole look). */
export function newStamp(src, group = null) {
  return { ...DEFAULT_STAMP, ...groupLook(group), src: path(src), group: group?.id ?? null };
}

/* ---------- groups ---------- */

export const DEFAULT_GROUPS = Object.freeze({
  schemaVersion: GROUPS_VERSION,
  groups: Object.freeze([
    { id: "players", name: "Players", color: "#2f6fd6", border: "steel", bg: "glow" },
    { id: "npc", name: "NPC", color: "#3e9b4f", border: "steel", bg: "glow" },
    { id: "mob", name: "Mob", color: "#c42a2a", border: "steel", bg: "glow" },
    { id: "boss", name: "Boss", color: "#6e0f14", border: "bronze", bg: "rays" },
    { id: "neutral", name: "Neutral NPC", color: "#8b8f96", border: "steel", bg: "glow" }
  ]),
  byKind: Object.freeze({ player: "players", npc: "npc", mob: "mob", boss: "boss", summon: "players" })
});
export const GROUP_LIMITS = Object.freeze({ groups: 24, name: 32 });

const readGroup = (g) => {
  if (!isPlainObject(g) || !GROUP_ID.test(g.id ?? "") || !isHex(g.color)) return null;
  const look = groupLook(g);
  return {
    id: g.id, name: (typeof g.name === "string" && g.name.trim() ? g.name.trim() : g.id).slice(0, GROUP_LIMITS.name), color: g.color.toLowerCase(),
    border: look.border, borderImg: look.borderImg, natural: g.natural === true, rarity: look.rarity, moves: look.moves, opacity: look.opacity, bg: look.bg, bgColor: look.bgColor, bgOpacity: look.bgOpacity
  };
};

/** The token groups setting, cleaned. Never empty: an unreadable setting is the default set. */
export function readTokenGroups(raw) {
  const base = () => ({ schemaVersion: GROUPS_VERSION, groups: DEFAULT_GROUPS.groups.map((g) => ({ ...g })), byKind: { ...DEFAULT_GROUPS.byKind } });
  if (!isPlainObject(raw) || raw.schemaVersion !== GROUPS_VERSION || !Array.isArray(raw.groups)) return base();
  const seen = new Set();
  const groups = raw.groups.map(readGroup).filter((g) => g && !seen.has(g.id) && seen.add(g.id)).slice(0, GROUP_LIMITS.groups);
  if (!groups.length) return base();
  const byKind = {};
  for (const k of ACTOR_KINDS) byKind[k] = seen.has(raw.byKind?.[k]) ? raw.byKind[k] : (seen.has(DEFAULT_GROUPS.byKind[k]) ? DEFAULT_GROUPS.byKind[k] : groups[0].id);
  return { schemaVersion: GROUPS_VERSION, groups, byKind };
}

/** The group for an actor kind ("player", "npc", …) or a stamp's own group id. */
export function groupFor(cfg, { kind = null, id = null } = {}) {
  const c = readTokenGroups(cfg);
  return c.groups.find((g) => g.id === id) ?? c.groups.find((g) => g.id === c.byKind[kind]) ?? c.groups[0];
}

const slug = (name, taken) => {
  const b = String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 18) || "group";
  let id = b;
  for (let n = 2; taken.has(id); n += 1) id = `${b}-${n}`;
  return id;
};

/**
 * One change from the settings editor. op: { op: "add" } | { op: "remove", id } | { op: "set", id, field, value }
 *   | { op: "kind", kind, value } → the new setting (unchanged when the change makes no sense).
 */
export function editTokenGroups(raw, a) {
  const c = readTokenGroups(raw);
  const groups = c.groups.map((g) => ({ ...g }));
  const byKind = { ...c.byKind };
  const find = (id) => groups.find((g) => g.id === id);
  if (a?.op === "add" && groups.length < GROUP_LIMITS.groups) {
    const name = typeof a.name === "string" && a.name.trim() ? a.name.trim().slice(0, GROUP_LIMITS.name) : "New group";
    groups.push(readGroup({ id: slug(name, new Set(groups.map((g) => g.id))), name, color: isHex(a.color) ? a.color.toLowerCase() : "#8b8f96", border: "steel", bg: "glow" }));
  } else if (a?.op === "remove" && find(a.id) && groups.length > 1) {
    groups.splice(groups.indexOf(find(a.id)), 1);
    for (const k of ACTOR_KINDS) if (byKind[k] === a.id) byKind[k] = groups[0].id;
  } else if (a?.op === "set" && find(a.id)) {
    const g = find(a.id);
    if (a.field === "name" && typeof a.value === "string" && a.value.trim()) g.name = a.value.trim().slice(0, GROUP_LIMITS.name);
    if (a.field === "color" && isHex(a.value)) g.color = a.value.toLowerCase();
    if (a.field === "border" && BORDERS.includes(a.value)) Object.assign(g, { border: a.value, borderImg: "" });
    if (a.field === "borderImg" && path(a.value)) Object.assign(g, { border: "custom", borderImg: path(a.value) });
    if (a.field === "bg" && BACKS.includes(a.value)) g.bg = a.value;
    // Its own metal, the group's colour or a rarity: one of the three.
    if (a.field === "natural") Object.assign(g, { natural: a.value === true || a.value === "true", rarity: null });
    if (a.field === "rarity") Object.assign(g, { rarity: readRarity(a.value) }, readRarity(a.value) ? { natural: false } : {});
    if (a.field === "moves") g.moves = a.value === true || a.value === "true";
    if (a.field === "bgColor") g.bgColor = isHex(a.value) ? a.value.toLowerCase() : null;
    if (a.field === "opacity" || a.field === "bgOpacity") g[a.field] = num(Number(a.value), STAMP_LIMITS[a.field], g[a.field]);
  } else if (a?.op === "kind" && ACTOR_KINDS.includes(a.kind) && find(a.value)) {
    byKind[a.kind] = a.value;
  }
  return { schemaVersion: GROUPS_VERSION, groups, byKind };
}

/* ---------- drawing maths ---------- */

/** Radii of a token of `size` px: r (outside), ring (its width), inner (the round window the picture shows in). */
export function stampGeometry(size = TOKEN_PX, border = "") {
  const r = size / 2;
  const ring = size * (isPictureBorder(border) ? PICTURE_BORDERS[border] : RING);
  return { size, r, ring, inner: r - ring + size * UNDER };
}

/**
 * Where the picture is drawn: centre, size (it covers the round window at zoom 100) and turn in radians.
 * x / y move it by % of the token's width.
 */
export function placeImage(stamp, iw, ih, size = TOKEN_PX) {
  const s = readStamp({ ...DEFAULT_STAMP, ...stamp }) ?? DEFAULT_STAMP;
  const { inner } = stampGeometry(size, s.border);
  const k = ((2 * inner) / Math.max(1, Math.min(iw, ih))) * (s.zoom / 100);
  return { cx: size / 2 + (s.x / 100) * size, cy: size / 2 + (s.y / 100) * size, w: iw * k, h: ih * k, rot: (s.rot * Math.PI) / 180 };
}

/**
 * Room for the pop-out (owner 2026-12-13: "kinda useless if it gets cut"): a token with a pop-out is saved with empty
 * space around its ring (the ring fills 1 / POP_SCALE of the picture) and its file name ends in "-pop.png"; on the
 * map it is drawn POP_SCALE times bigger, so the ring keeps its size and the popped part reaches past it.
 */
export const POP_SCALE = 1.5;
export const hasPop = (stamp) => readPop(stamp?.pop).some((m) => m.k !== "erase");
/** The token needs that room: a part of the picture pops out, or its border stands out past the ring. */
export const needsRoom = (stamp) => hasPop(stamp) || isGrand(stamp?.border);
export const popScaleOf = (src) => (typeof src === "string" && /-pop\.png$/i.test(src.split("?")[0]) ? POP_SCALE : 1);
/**
 * A token's picture changes from `from` to `to`: the texture scale it needs (keeping a mirror), or null to leave it.
 * scaleX / scaleY: the current ones.
 */
export function popTextureScale(from, to, scaleX = 1, scaleY = 1) {
  const a = popScaleOf(from), b = popScaleOf(to);
  if (a === b) return null;
  const sx = Math.sign(scaleX || 1), sy = Math.sign(scaleY || 1);
  // Any size of its own the token had is kept: only the pop-out part of the scale changes.
  return { scaleX: sx * (Math.abs(scaleX || 1) / a) * b, scaleY: sy * (Math.abs(scaleY || 1) / a) * b };
}

/** A point of the token (tx, ty in token px) → where it falls on the picture ([u, v], 0–1 of its width and height). */
export function popPoint(stamp, iw, ih, tx, ty, size = TOKEN_PX) {
  const p = placeImage(stamp, iw, ih, size);
  const dx = tx - p.cx, dy = ty - p.cy;
  const c = Math.cos(-p.rot), s = Math.sin(-p.rot);
  const x = dx * c - dy * s, y = dx * s + dy * c;
  return [(x + p.w / 2) / Math.max(1e-6, p.w), (y + p.h / 2) / Math.max(1e-6, p.h)];
}

/** Dragging the picture by (dx, dy) px on a preview `px` wide → the stamp's new x / y. */
export function panStamp(stamp, dx, dy, px) {
  const w = Math.max(1, px);
  return { ...stamp, x: num(stamp.x + (dx / w) * 100, STAMP_LIMITS.x, 0), y: num(stamp.y + (dy / w) * 100, STAMP_LIMITS.y, 0) };
}

/** The colours a stamp is drawn with, its own or its group's. */
export function stampColors(stamp, group) {
  const g = group?.color ?? DEFAULT_GROUPS.groups[0].color;
  // "natural" is only for picture rings; Buxa's own rings are drawn in the group's colour then.
  const color = stamp.color === NATURAL ? (isPictureBorder(stamp.border) ? NATURAL : g) : stamp.color ?? g;
  return { color: stamp.rarity ? RARITY_HEX[stamp.rarity] : color, bgColor: stamp.bgColor ?? g };
}

/** The stamp a token picture was made with: the actor's own, or one of its looks'. flags: the actor's Buxa flags. */
export function stampOfPicture(flags, src) {
  if (!src || !flags) return null;
  const own = [flags.tokenStamp, ...(Array.isArray(flags.looks?.cards) ? flags.looks.cards.map((c) => c?.stamp) : [])];
  return readStamp(own.find((s) => s?.token === src));
}

/**
 * The picture the sheet shows round (owner 2026-12-12: the full body often shows a chest, not a face): the stamp's
 * face when it was made from the picture in use; otherwise the full body.
 */
export function portraitOf({ img, stamp, mode = "body" }) {
  const s = readStamp(stamp);
  if (!s?.face) return img;
  return mode === "own" || s.src === img ? s.face : img;
}

/** The actor's kind for its group: character → player; an NPC is its Buxa kind. */
export function kindOf(type, npcKind) {
  if (type === "character") return "player";
  return ACTOR_KINDS.includes(npcKind) ? npcKind : "npc";
}
