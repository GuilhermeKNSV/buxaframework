/**
 * Buxa's own token rings and backgrounds (owner 2026-12-12), drawn as SVG from one colour so every style can be
 * recoloured and faded. Nothing here is copied from another site's art. Pure: returns SVG text.
 * The drawing is 100 × 100: the ring is RING of the width, its inside edge is where the picture's round window ends.
 */
import { RING, BACKS } from "./stamp.mjs";

const W = RING * 100;
const IN = 50 - W;

/** A colour mixed toward another (t 0 → 1). Both #rrggbb. */
export function mix(hex, to, t) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const a = p(hex);
  const b = p(to);
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
}
const light = (c, t) => mix(c, "#ffffff", t);
const dark = (c, t) => mix(c, "#000000", t);
const f = (n) => Math.round(n * 100) / 100;

/** Points around the centre: n of them at radius r, starting at the top. */
const around = (n, r, start = -90) => Array.from({ length: n }, (_, i) => {
  const a = ((start + (360 / n) * i) * Math.PI) / 180;
  return [f(50 + r * Math.cos(a)), f(50 + r * Math.sin(a)), f((start + (360 / n) * i) + 90)];
});

const band = (r0, r1, paint, extra = "") => `<circle cx="50" cy="50" r="${f((r0 + r1) / 2)}" fill="none" stroke="${paint}" stroke-width="${f(r1 - r0)}"${extra}/>`;
const edge = (r, c, w = 0.5, o = 0.55) => `<circle cx="50" cy="50" r="${f(r)}" fill="none" stroke="${c}" stroke-width="${w}" stroke-opacity="${o}"/>`;

/** The soft shadow the ring throws on the picture (as on the owner's samples). */
const shade = (id) => `<radialGradient id="${id}s" cx="50" cy="50" r="${IN}" gradientUnits="userSpaceOnUse"><stop offset="0.8" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.5"/></radialGradient>`;
const shadow = (id) => `<circle cx="50" cy="50" r="${IN}" fill="url(#${id}s)"/>`;

/** A band lit from the top: lighter above, darker below. */
const lit = (id, c) => `<linearGradient id="${id}l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${light(c, 0.3)}"/><stop offset="0.5" stop-color="${c}"/><stop offset="1" stop-color="${dark(c, 0.3)}"/></linearGradient>`;

/** The classic ring: a lit outer band and a darker inner band. */
const classic = (id, c) => band(50 - W * 0.56, 50, `url(#${id}l)`) + band(IN, 50 - W * 0.56, dark(c, 0.5)) + edge(49.7, dark(c, 0.7), 0.6) + edge(50 - W * 0.56, dark(c, 0.75), 0.4);

const STYLES = {
  classic,
  flat: (id, c) => band(IN, 50, c) + edge(49.7, dark(c, 0.6), 0.6) + edge(IN + 0.2, dark(c, 0.6), 0.5),
  double: (id, c) => band(50 - W * 0.38, 50, `url(#${id}l)`) + band(IN + W * 0.42, 50 - W * 0.38, dark(c, 0.65)) + band(IN, IN + W * 0.42, light(c, 0.15)) + edge(49.7, dark(c, 0.7), 0.6),
  studded: (id, c) => classic(id, c) + around(12, 50 - W * 0.28).map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.15" fill="${light(c, 0.55)}" stroke="${dark(c, 0.6)}" stroke-width="0.35"/>`).join(""),
  notched: (id, c) => classic(id, c) + around(8, 50 - W * 0.28).map(([x, y, a]) => `<rect x="${f(x - 0.7)}" y="${f(y - W * 0.3)}" width="1.4" height="${f(W * 0.6)}" fill="${dark(c, 0.65)}" transform="rotate(${a} ${x} ${y})"/>`).join(""),
  thorny: (id, c) => around(16, 0).map(([, , a]) => `<path d="M48.4 ${f(50 - (50 - W * 0.62))} L50 0.4 L51.6 ${f(50 - (50 - W * 0.62))} Z" fill="${dark(c, 0.15)}" stroke="${dark(c, 0.6)}" stroke-width="0.3" transform="rotate(${a} 50 50)"/>`).join("")
    + band(IN, 50 - W * 0.38, `url(#${id}l)`) + edge(50 - W * 0.38, dark(c, 0.7), 0.5) + edge(IN + 0.2, dark(c, 0.7), 0.4),
  gem: (id, c) => classic(id, c) + [[50, 50 + 50 - W * 0.5, 3.4], [50, W * 0.5, 2.2]].map(([x, y, s]) => `<path d="M${x} ${f(y - s)} L${f(x + s * 0.8)} ${y} L${x} ${f(y + s)} L${f(x - s * 0.8)} ${y} Z" fill="${light(c, 0.45)}" stroke="${dark(c, 0.6)}" stroke-width="0.4"/><path d="M${x} ${f(y - s)} L${f(x + s * 0.8)} ${y} L${x} ${y} Z" fill="#fff" fill-opacity="0.35"/>`).join(""),
  braided: (id, c) => band(IN, 50, dark(c, 0.55)) + band(50 - W * 0.92, 50 - W * 0.08, light(c, 0.1), ` stroke-dasharray="3.2 1.6"`) + band(50 - W * 0.92, 50 - W * 0.08, dark(c, 0.2), ` stroke-dasharray="1.6 3.2" stroke-dashoffset="2.4" stroke-opacity="0.8"`) + edge(49.7, dark(c, 0.7), 0.6) + edge(IN + 0.2, dark(c, 0.7), 0.5)
};

const svg = (px, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${px}" height="${px}">${body}</svg>`;
const uid = (id) => String(id ?? "r").replace(/[^A-Za-z0-9_-]/g, "") || "r";

/** A ring: style (BORDERS), its colour (#rrggbb), opacity 0–100, drawn px wide. "none" is only the soft shadow. */
export function ringSvg(style, { color = "#8b8f96", opacity = 100, px = 100, id = "r", shadowOn = true } = {}) {
  const k = uid(id);
  const draw = STYLES[style] ?? STYLES.classic;
  const ring = style === "none" ? "" : `<g opacity="${f(opacity / 100)}">${draw(k, color)}</g>`;
  return svg(px, `<defs>${lit(k, color)}${shade(k)}</defs>${shadowOn ? shadow(k) : ""}${ring}`);
}

/** A background, filling the whole square (the token clips it round). */
export function backSvg(style, { color = "#8b8f96", opacity = 100, px = 100, id = "b" } = {}) {
  const k = uid(id);
  const s = BACKS.includes(style) ? style : "solid";
  if (s === "none") return svg(px, "");
  const base = `<rect width="100" height="100" fill="${dark(color, 0.35)}"/>`;
  const art = {
    solid: `<rect width="100" height="100" fill="${color}"/>`,
    glow: `<defs><radialGradient id="${k}g" cx="0.5" cy="0.45" r="0.6"><stop offset="0" stop-color="${light(color, 0.35)}"/><stop offset="1" stop-color="${dark(color, 0.55)}"/></radialGradient></defs><rect width="100" height="100" fill="url(#${k}g)"/>`,
    rays: base + around(18, 0).map(([, , a]) => `<path d="M50 50 L41 -25 L59 -25 Z" fill="${light(color, 0.12)}" transform="rotate(${a} 50 50)"/>`).join(""),
    dots: `<defs><pattern id="${k}d" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="${color}"/><circle cx="4" cy="4" r="1.4" fill="${dark(color, 0.35)}"/></pattern></defs><rect width="100" height="100" fill="url(#${k}d)"/>`,
    stripes: `<defs><pattern id="${k}t" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="9" height="9" fill="${color}"/><rect width="4" height="9" fill="${dark(color, 0.25)}"/></pattern></defs><rect width="100" height="100" fill="url(#${k}t)"/>`
  }[s];
  return svg(px, `<g opacity="${f(opacity / 100)}">${art}</g>`);
}

/** SVG text as a data URL (for an <img> or a canvas). */
export const svgUrl = (text) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
