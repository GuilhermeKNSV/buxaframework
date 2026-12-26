import { ringSvg, svgUrl } from "../../core/tokens/rings.mjs";
import { IN } from "../../core/tokens/ring-tools.mjs";
import { isPictureBorder, isGrand, placeImage, readPop, POP_SCALE, TOKEN_PX } from "../../core/tokens/stamp.mjs";
import { isAnimated, RARITY_HEX, rarityRank } from "../../core/rarity.mjs";
import { installMaterials } from "../rarity/material-element.mjs";
import { loadImage, pictureRing } from "./pictures.mjs";
import { popped } from "./pop-mask.mjs";

/**
 * A ring that wears a rarity (owner 2026-12-23: "let me apply rarity colours to the borders, with the animations and
 * everything"). The rarity's own material, the one its cards and tiles are painted with, fills the shape of any border;
 * the border's carving shades it. Above the common rarities it also gives off light, and the high ones shed sparks.
 * The canvas always has a pop-out's room around the ring (POP_SCALE), so the light has somewhere to go.
 */
const GREY = "#808080"; // hard light leaves the material as it is where the ring is this grey
const UNITS = 150; // the material's width in its own units: the ring is 100 of them, as in rings.mjs
const ZOOM = 1.5;
const REST = 7.3; // the moment a still ring shows
const GLOW_FROM = rarityRank("rare");
const SPARKS_FROM = rarityRank("legendary");

/** Does this ring give off light (its preview then needs room around it)? */
export const ringGlows = (stamp) => isAnimated(stamp?.rarity) && rarityRank(stamp.rarity) >= GLOW_FROM;

/** Resolves once the rarity's program is compiled (or cannot be: 6 s at most). */
function ready(painter, id) {
  if (!painter.ok) return Promise.resolve(false);
  painter.prepare([id]);
  if (painter.allReady([id])) return Promise.resolve(true);
  return new Promise((resolve) => {
    const done = (v) => { clearTimeout(timer); off(); resolve(v); };
    const timer = setTimeout(() => done(false), 6000);
    const off = painter.onReady(() => { if (painter.allReady([id])) done(true); });
  });
}

/** The border's shape in plain grey: its alpha cuts the material, its light and dark shade it. */
async function shapeOf(doc, stamp, size, px) {
  const cv = doc.createElement("canvas");
  cv.width = cv.height = size;
  const c = cv.getContext("2d");
  c.imageSmoothingQuality = "high";
  const m = (size - px) / 2;
  if (isPictureBorder(stamp.border)) {
    const pic = await pictureRing(doc, stamp.border, { color: "#a0a0a0", px });
    if (pic) c.drawImage(pic, m, m, px, px);
  } else if (stamp.border === "custom") {
    const pic = await loadImage(doc, stamp.borderImg);
    if (pic) { c.filter = "grayscale(1)"; c.drawImage(pic, m, m, px, px); c.filter = "none"; }
  } else {
    const pic = await loadImage(doc, svgUrl(ringSvg(stamp.border, { color: GREY, px: size, id: "s", shadowOn: false, room: true })));
    if (pic) c.drawImage(pic, 0, 0, size, size);
  }
  // What pops out of the picture stays over the ring: that part of the ring is never painted.
  const pop = readPop(stamp.pop);
  const img = pop.length ? await loadImage(doc, stamp.src) : null;
  if (img) {
    const k = px / TOKEN_PX;
    c.globalCompositeOperation = "destination-out";
    c.drawImage(popped(cv, new (doc.defaultView.DOMMatrix)([k, 0, 0, k, m, m]), placeImage(stamp, img.naturalWidth, img.naturalHeight, TOKEN_PX), img, pop), 0, 0);
  }
  return cv;
}

/** The light around it: the shape blurred, in the rarity's colour. */
function haloOf(doc, shape, color, px) {
  const cv = doc.createElement("canvas");
  cv.width = cv.height = shape.width;
  const c = cv.getContext("2d");
  for (const [blur, a] of [[0.075, 0.8], [0.03, 0.75]]) { c.filter = `blur(${px * blur}px)`; c.globalAlpha = a; c.drawImage(shape, 0, 0); }
  c.filter = "none";
  c.globalAlpha = 1;
  c.globalCompositeOperation = "source-in";
  c.fillStyle = color;
  c.fillRect(0, 0, cv.width, cv.height);
  return cv;
}

/**
 * → { canvas, paint(t) } or null (no ring, or this computer cannot paint materials: the ring is then drawn in the
 * rarity's plain colour). t: seconds; null paints it at rest, without its light, as it is saved in the token's picture.
 */
export async function rarityRing(doc, stamp, { px = TOKEN_PX } = {}) {
  if (!stamp.rarity || stamp.border === "none") return null;
  const { painter } = installMaterials(doc.defaultView);
  if (!(await ready(painter, stamp.rarity))) return null;
  const size = Math.round(px * POP_SCALE);
  const shape = await shapeOf(doc, stamp, size, px);
  const color = RARITY_HEX[stamp.rarity];
  const rank = rarityRank(stamp.rarity);
  const halo = rank >= GLOW_FROM ? haloOf(doc, shape, color, px) : null;
  const canvas = doc.createElement("canvas");
  canvas.width = canvas.height = size;
  const skin = doc.createElement("canvas");
  const c = canvas.getContext("2d");
  const s = skin.getContext("2d");
  const fade = (stamp.opacity ?? 100) / 100;
  const strength = Math.min(1, 0.5 + (rank - GLOW_FROM) * 0.045);
  const sparks = rank < SPARKS_FROM ? 0 : isGrand(stamp.border) ? 16 : 12;

  function paint(t) {
    const at = t ?? REST;
    const ok = painter.draw(skin, { rarity: stamp.rarity, mode: "ring", w: UNITS, h: UNITS, dpr: size / UNITS, zoom: ZOOM, inner: IN, art: [UNITS / 2, UNITS / 2], head: UNITS, t: at, light: [UNITS * (0.5 + 0.42 * Math.cos(at * 0.6)), UNITS * (0.5 + 0.42 * Math.sin(at * 0.6))] });
    if (!ok) return false;
    s.globalCompositeOperation = "hard-light";
    s.drawImage(shape, 0, 0);
    s.globalCompositeOperation = "destination-in";
    s.drawImage(shape, 0, 0);
    s.globalCompositeOperation = "source-over";
    c.clearRect(0, 0, size, size);
    if (halo && t !== null) { c.globalAlpha = fade * strength * (0.72 + 0.28 * Math.sin(at * 1.7)); c.drawImage(halo, 0, 0); }
    c.globalAlpha = fade;
    c.drawImage(skin, 0, 0);
    if (sparks && t !== null) shed(at);
    c.globalAlpha = 1;
    return true;
  }

  /** Sparks leave the ring, drift out and up, and go out. */
  function shed(t) {
    c.globalCompositeOperation = "lighter";
    for (let i = 0; i < sparks; i += 1) {
      const life = 2.6 + (i % 5) * 0.45, n = t / life + i * 0.618, age = n % 1, seed = Math.floor(n) * 2.39996 + i * 1.7;
      const r = px * (0.47 + age * 0.17), x = size / 2 + Math.cos(seed + age * 0.5) * r, y = size / 2 + Math.sin(seed + age * 0.5) * r - age * age * px * 0.06;
      const w = px * (0.006 + (i % 3) * 0.003) * (1 - age * 0.5);
      c.globalAlpha = fade * Math.sin(age * Math.PI);
      c.fillStyle = color;
      c.beginPath(); c.arc(x, y, w * 2.2, 0, Math.PI * 2); c.globalAlpha *= 0.35; c.fill();
      c.globalAlpha = fade * Math.sin(age * Math.PI);
      c.fillStyle = "#fff";
      c.beginPath(); c.arc(x, y, w, 0, Math.PI * 2); c.fill();
    }
    c.globalCompositeOperation = "source-over";
  }

  paint(null);
  return { canvas, paint };
}

/** Do rings move here now: the world's animated rarities are on and this person has not asked for less motion. */
export const ringsMove = (doc) => !installMaterials(doc.defaultView).calm();
