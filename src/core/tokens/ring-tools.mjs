/**
 * Drawing tools shared by the token rings (rings.mjs, rings-ornate.mjs, rings-grand.mjs). Pure: SVG text only.
 * The drawing is 100 × 100, centre 50 50; the ring runs from IN (where the picture's round window ends) to 50.
 */
export const RING_SHARE = 0.078;
export const W = RING_SHARE * 100;
export const IN = 50 - W;

/** A colour mixed toward another (t 0 → 1). Both #rrggbb. */
export function mix(hex, to, t) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const a = p(hex);
  const b = p(to);
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
}
export const light = (c, t) => mix(c, "#ffffff", t);
export const dark = (c, t) => mix(c, "#000000", t);
export const f = (n) => Math.round(n * 100) / 100;

/** Points around the centre: n of them at radius r, starting at the top. [x, y, turn] */
export const around = (n, r, start = -90) => Array.from({ length: n }, (_, i) => {
  const a = ((start + (360 / n) * i) * Math.PI) / 180;
  return [f(50 + r * Math.cos(a)), f(50 + r * Math.sin(a)), f((start + (360 / n) * i) + 90)];
});
/** One point: degrees clockwise from the top, radius. */
export const at = (deg, r) => { const a = ((deg - 90) * Math.PI) / 180; return [f(50 + r * Math.cos(a)), f(50 + r * Math.sin(a))]; };

export const band = (r0, r1, paint, extra = "") => `<circle cx="50" cy="50" r="${f((r0 + r1) / 2)}" fill="none" stroke="${paint}" stroke-width="${f(r1 - r0)}"${extra}/>`;
export const edge = (r, c, w = 0.5, o = 0.55) => `<circle cx="50" cy="50" r="${f(r)}" fill="none" stroke="${c}" stroke-width="${w}" stroke-opacity="${o}"/>`;
export const disc = (x, y, r, fill, extra = "") => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${fill}"${extra}/>`;
/** A shape placed on the ring: moved to (x, y), turned, sized. Its own "up" is away from the centre when turned by at()'s angle. */
export const put = (x, y, turn, body, scale = 1) => `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(turn)})${scale === 1 ? "" : ` scale(${typeof scale === "number" ? f(scale) : scale})`}">${body}</g>`;
export const mirror = (body) => `${body}<g transform="translate(100 0) scale(-1 1)">${body}</g>`;
export const path = (d, fill, stroke = "none", w = 0.4, extra = "") => `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${w}" stroke-linejoin="round"${extra}/>`;
export const line = (d, stroke, w = 0.6, o = 1) => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-opacity="${o}" stroke-linecap="round" stroke-linejoin="round"/>`;

/** Only what falls outside the picture's window: a sword passes behind the token, not over its face. */
export const outside = (id, body) => `<mask id="${id}o" maskUnits="userSpaceOnUse" x="-25" y="-25" width="150" height="150"><rect x="-25" y="-25" width="150" height="150" fill="#fff"/><circle cx="50" cy="50" r="${IN + 1}" fill="#000"/></mask><g mask="url(#${id}o)">${body}</g>`;

/** The same "random" number every time for the same n (0 – 1): a ring must look the same each time it is drawn. */
export const rnd = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

/** A pointed blade (a leaf, a flame, a feather) from 0 0 up to 0 -len, w wide at its belly, bent sideways by `bend`. */
export const blade = (len, w, bend = 0, belly = 0.4) => `M0 0 C${f(w)} ${f(-len * belly * 0.5)} ${f(w + bend * 0.4)} ${f(-len * (belly + 0.25))} ${f(bend)} ${f(-len)} C${f(-w + bend * 0.4)} ${f(-len * (belly + 0.25))} ${f(-w)} ${f(-len * belly * 0.5)} 0 0 Z`;

/** A ribbon along a curve: curve(t) → [x, y], width(t), both for t 0 → 1. Returns path data. */
export function ribbon(curve, width, n = 24) {
  const left = [];
  const right = [];
  for (let i = 0; i <= n; i += 1) {
    const t = i / n;
    const [x, y] = curve(t);
    const [ax, ay] = curve(Math.max(0, t - 0.01));
    const [bx, by] = curve(Math.min(1, t + 0.01));
    const l = Math.hypot(bx - ax, by - ay) || 1;
    const w = width(t) / 2;
    const nx = (-(by - ay) / l) * w;
    const ny = ((bx - ax) / l) * w;
    left.push(`${f(x + nx)} ${f(y + ny)}`);
    right.unshift(`${f(x - nx)} ${f(y - ny)}`);
  }
  return `M${left.join(" L")} L${right.join(" L")} Z`;
}
/** A cubic curve through four points, as a function of t. */
export const bezier = (a, b, c, d) => (t) => [0, 1].map((i) => (1 - t) ** 3 * a[i] + 3 * (1 - t) ** 2 * t * b[i] + 3 * (1 - t) * t * t * c[i] + t ** 3 * d[i]);

/** Gradients every ring may use: l lit from the top, m polished metal (light catches it twice), g a glow outward. */
export const paints = (id, c) => `<linearGradient id="${id}l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${light(c, 0.3)}"/><stop offset="0.5" stop-color="${c}"/><stop offset="1" stop-color="${dark(c, 0.3)}"/></linearGradient>`
  + `<linearGradient id="${id}m" x1="0.1" y1="0" x2="0.9" y2="1"><stop offset="0" stop-color="${light(c, 0.55)}"/><stop offset="0.22" stop-color="${c}"/><stop offset="0.45" stop-color="${dark(c, 0.45)}"/><stop offset="0.62" stop-color="${light(c, 0.35)}"/><stop offset="0.8" stop-color="${dark(c, 0.15)}"/><stop offset="1" stop-color="${dark(c, 0.55)}"/></linearGradient>`;

/** A polished ring between two radii: metal with a bright outer lip and a dark inner one. */
export const metal = (id, c, r0 = IN, r1 = 50) => band(r0, r1, `url(#${id}m)`) + edge(r1 - 0.25, dark(c, 0.75), 0.5, 0.9) + edge(r1 - 0.85, light(c, 0.65), 0.45, 0.7) + edge(r0 + 0.25, dark(c, 0.8), 0.5, 0.9) + edge(r0 + 0.8, light(c, 0.4), 0.35, 0.5);
/** A dark channel to put carvings in, held by two thin polished rims. */
export const channel = (id, c, rim = 1.2) => band(IN, 50, dark(c, 0.74)) + metal(id, c, 50 - rim, 50) + metal(id, c, IN, IN + rim);
/** A cut stone, s big: four facets and a glint. */
export const stone = (c, s) => path(`M0 ${-s} L${f(s * 0.8)} 0 L0 ${s} L${f(-s * 0.8)} 0 Z`, light(c, 0.35), dark(c, 0.7), 0.45)
  + path(`M0 ${-s} L${f(s * 0.8)} 0 L0 0 Z`, light(c, 0.75)) + path(`M0 ${s} L${f(-s * 0.8)} 0 L0 0 Z`, dark(c, 0.25)) + disc(-s * 0.2, -s * 0.35, s * 0.14, "#ffffff", ` fill-opacity="0.9"`);
