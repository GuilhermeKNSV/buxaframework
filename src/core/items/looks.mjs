/**
 * Visual extras of one item (items R79-R80; design m2d/Visuals). Pure.
 * - stackArt: by quantity threshold (each unique, 2+), a replacement image, or a composite of 2-12 copies of the
 *   item's image, each layer with x, y (% of the tile), size %, turn ° and opacity %.
 * - scene: how the item lies on the map: its own image (empty = the item image), size %, turn °, opacity %,
 *   and where its beam and name sit (offset in % of the item, size %). Reset = remove the object.
 */
import { isPlainObject } from "../deep.mjs";

const IMG = /^[^<>"'`\s][^<>"'`]{0,500}$/;
const between = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;

export const SCENE_DEFAULT = Object.freeze({ img: "", scale: 100, rot: 0, opacity: 100, beam: { x: 0, y: 0, scale: 100 }, name: { x: 0, y: 0, scale: 100 } });

function checkLayer(l, f, err) {
  if (!isPlainObject(l)) return err(f, "layer");
  if (!between(l.x, -100, 100)) err(`${f}.x`, "-100 to 100");
  if (!between(l.y, -100, 100)) err(`${f}.y`, "-100 to 100");
  if (!between(l.size, 10, 200)) err(`${f}.size`, "10 to 200 %");
  if (!between(l.rot, -180, 180)) err(`${f}.rot`, "-180 to 180°");
  if (!between(l.opacity, 0, 100)) err(`${f}.opacity`, "0 to 100 %");
  return undefined;
}

export function validateStackArt(list, err) {
  if (list === undefined) return;
  if (!Array.isArray(list) || list.length > 10) return err("stackArt", "up to 10 thresholds");
  const seen = new Set();
  list.forEach((t, i) => {
    const f = `stackArt.${i}`;
    if (!isPlainObject(t)) return err(f, "threshold");
    if (!between(t.min, 2, 999999)) err(`${f}.min`, "2 or more");
    else if (seen.has(t.min)) err(`${f}.min`, "each quantity only once");
    seen.add(t.min);
    if (t.layers !== undefined) {
      if (!Array.isArray(t.layers) || t.layers.length < 2 || t.layers.length > 12) err(`${f}.layers`, "2 to 12 copies");
      else t.layers.forEach((l, k) => checkLayer(l, `${f}.layers.${k}`, err));
    } else if (!(typeof t.img === "string" && IMG.test(t.img))) err(`${f}.img`, "pick an image");
    return undefined;
  });
  return undefined;
}

export function validateSceneLook(look, err) {
  if (look === undefined || look === null) return;
  if (!isPlainObject(look)) return err("scene", "object");
  if (look.img !== undefined && look.img !== "" && !(typeof look.img === "string" && IMG.test(look.img))) err("scene.img", "pick an image");
  if (look.scale !== undefined && !between(look.scale, 20, 400)) err("scene.scale", "20 to 400 %");
  if (look.rot !== undefined && !between(look.rot, -180, 180)) err("scene.rot", "-180 to 180°");
  if (look.opacity !== undefined && !between(look.opacity, 0, 100)) err("scene.opacity", "0 to 100 %");
  // Owner 2026-11-14: the picture can sit off-centre (so a long sword stands on its shadow).
  if (look.x !== undefined && !between(look.x, -100, 100)) err("scene.x", "-100 to 100 %");
  if (look.y !== undefined && !between(look.y, -100, 100)) err("scene.y", "-100 to 100 %");
  for (const part of ["beam", "name"]) {
    const p = look[part];
    if (p === undefined) continue;
    if (!isPlainObject(p)) { err(`scene.${part}`, "object"); continue; }
    if (p.x !== undefined && !between(p.x, -300, 300)) err(`scene.${part}.x`, "-300 to 300");
    if (p.y !== undefined && !between(p.y, -300, 300)) err(`scene.${part}.y`, "-300 to 300");
    if (p.scale !== undefined && !between(p.scale, 20, 400)) err(`scene.${part}.scale`, "20 to 400 %");
  }
}

/** A neat starting pile of n copies (fanned, slightly turned, front copies on top). */
export function autoLayers(n) {
  const count = Math.max(2, Math.min(12, n));
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2;
    const r = count > 4 ? 22 : 14;
    return { x: Math.round(Math.cos(a) * r), y: Math.round(Math.sin(a) * r * 0.6), size: 70, rot: Math.round(((i * 37) % 50) - 25), opacity: 100 };
  });
}

/** The art for a quantity: the highest threshold reached, or null (the item image). */
export function stackArtFor(rules, quantity) {
  const list = (rules?.stackArt ?? []).filter((t) => quantity >= t.min).sort((a, b) => b.min - a.min);
  const t = list[0];
  if (!t) return null;
  return t.layers ? { layers: t.layers } : { img: t.img };
}

/** The item's look on the map, with defaults filled in. */
export function sceneLookOf(rules) {
  const s = isPlainObject(rules?.scene) ? rules.scene : {};
  return {
    img: s.img || "",
    scale: s.scale ?? 100, rot: s.rot ?? 0, opacity: s.opacity ?? 100, x: s.x ?? 0, y: s.y ?? 0,
    beam: { ...SCENE_DEFAULT.beam, ...(s.beam ?? {}) },
    name: { ...SCENE_DEFAULT.name, ...(s.name ?? {}) }
  };
}

/** CSS transform for one composite layer inside a tile (centred). */
/** Inventory art transform (inventory R23): applied after the tile's centring and turn, so it turns with the item. */
export const artTransform = (a) => (a ? `translate(${a.x}%, ${a.y}%) rotate(${a.rot}deg) scale(${a.scale / 100})` : "none");

export const layerStyle = (l) => `left: calc(50% + ${l.x}%); top: calc(50% + ${l.y}%); width: ${l.size}%; height: ${l.size}%; transform: translate(-50%, -50%) rotate(${l.rot}deg); opacity: ${l.opacity / 100}`;
