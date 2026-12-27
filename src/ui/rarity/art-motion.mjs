import { landing, pose } from "./fronts.mjs";

/** Pictures light runs across: metals, stones, glass and holy things. */
const SHINY = new Set(["rare", "legendary", "mythical", "relic", "divine", "polished", "superior", "crystalline", "gilded", "royal", "opaline", "hallowed", "astral", "celestial", "eternal"]);
const LOOP = 5.5;

/** A band of light over the picture's own shape. at: seconds the card has been open, so a redrawn sheet does not restart it. */
export function shineOn(art, rarity, at, doc) {
  const img = art?.querySelector("img");
  if (!img || !SHINY.has(rarity) || img.classList.contains("bxf-plain-icon") || art.querySelector(".bxf-card__shine")) return;
  const i = doc.createElement("i");
  i.className = "bxf-card__shine";
  i.style.setProperty("--pic", `url("${img.src.replace(/["\\\n]/g, encodeURIComponent)}")`);
  i.style.setProperty("--at", `${-(at % LOOP).toFixed(2)}s`);
  i.append(doc.createElement("b"));
  art.append(i);
}

/**
 * The picture floats, lands when the sheet opens and leans away from the pointer. m: a front of <bxf-material>.
 * now: { t, since, pow, light, box }, or null to put it back.
 */
export function moveArt(m, now) {
  const art = m.art;
  if (!art) return;
  if (!now || art.classList.contains("is-framed")) { art.style.translate = art.style.scale = ""; return; }
  const p = pose(m.r, now.t), k = now.pow, fill = art.classList.contains("is-fill");
  const lean = m.pointer && now.light ? [(now.box.w * 0.6 - now.light[0]) * 0.022, (now.box.head * 0.5 - Math.min(now.light[1], now.box.head)) * 0.03] : [0, 0];
  m.lean = m.lean ? m.lean.map((v, i) => v + (lean[i] - v) * 0.12) : lean;
  const x = (p.x + m.lean[0]) * k, y = (p.y + m.lean[1]) * k, s = 1 + (p.s - 1) * k;
  // A picture that covers its side moves inside its own cut; one that stands free moves whole.
  const el = fill ? art.querySelector("img") : art, other = fill ? art : art.querySelector("img");
  if (other?.style.translate) other.style.translate = other.style.scale = "";
  el.style.translate = `${x.toFixed(2)}px ${y.toFixed(2)}px`;
  el.style.scale = ((fill ? 1.07 : 1) * s * landing(now.since)).toFixed(4);
}
