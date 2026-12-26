import { stampColors, isPictureBorder, isGrand, newStamp } from "../../core/tokens/stamp.mjs";
import { ringSvg, backSvg, svgUrl } from "../../core/tokens/rings.mjs";
import { stampLayers, drawStamp } from "./compose.mjs";
import { pictureRing } from "./pictures.mjs";

/**
 * The ring and background tiles (token stamper, Buxa settings → Tokens), drawn in the look's colours.
 * root: holds [data-ts-art="ring:<id>"] / [data-ts-art="bg:<id>"] · look: a stamp (or a group's look) · group: its group.
 */
export function paintTiles(root, look, group) {
  const doc = root.ownerDocument;
  const { color, bgColor } = stampColors(look, group);
  for (const art of root.querySelectorAll("[data-ts-art]")) {
    const [kind, id] = art.dataset.tsArt.split(":");
    if (kind === "ring" && isPictureBorder(id)) { pictureTile(art, id, color, look.opacity); continue; }
    const src = svgUrl(kind === "ring" ? ringSvg(id, { color, opacity: look.opacity, px: 56, id: `t${id}`, shadowOn: false, room: isGrand(id) }) : backSvg(id, { color: bgColor, opacity: look.bgOpacity, px: 56, id: `t${id}` }));
    const img = imgIn(art, doc);
    if (img.src !== src) img.src = src;
  }
}

function imgIn(art, doc) {
  let img = art.querySelector("img");
  if (!img) { img = doc.createElement("img"); img.alt = ""; art.append(img); }
  return img;
}

/** A picture ring's tile, tinted like the token will be (drawn once per colour). */
async function pictureTile(art, id, color, opacity) {
  const key = `${id}|${color}|${opacity}`;
  if (art.dataset.tsKey === key) return;
  art.dataset.tsKey = key;
  const c = await pictureRing(art.ownerDocument, id, { color, opacity, px: 112 });
  if (!c || art.dataset.tsKey !== key) return;
  imgIn(art, art.ownerDocument).src = c.toDataURL("image/png");
}

/** A group's token, drawn on a canvas with a sample picture (Buxa settings → Tokens: see each group's look). */
export async function paintGroupToken(canvas, group, sample) {
  const stamp = newStamp(sample, group);
  const key = JSON.stringify(stamp) + group.color;
  if (canvas.dataset.tsKey === key) return;
  canvas.dataset.tsKey = key;
  const layers = await stampLayers(canvas.ownerDocument, { stamp, group });
  if (canvas.dataset.tsKey === key) drawStamp(canvas, stamp, layers);
}
