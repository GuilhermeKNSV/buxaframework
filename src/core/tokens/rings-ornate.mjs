/**
 * Ornate rings (owner 2026-12-23: "more token borders, really cool ones"): carved, linked and painted, all inside the
 * token's own round. Each is (id, colour) → SVG text, drawn from one colour like the plain rings in rings.mjs.
 */
import { W, IN, light, dark, f, around, at, band, edge, disc, put, path, line, rnd, blade, metal, channel, stone, ribbon } from "./ring-tools.mjs";

const MID = 50 - W / 2;

/** Angular signs, 3.4 tall, centred on 0 0. */
const RUNES = [
  "M-0.8 1.7 V-1.7 L0.9 -0.4 M-0.8 0 L0.9 1.3", "M0 1.7 V-1.7 M0 -1.7 L1.1 -0.6 M0 -1.7 L-1.1 -0.6", "M-0.9 -1.7 L0.9 1.7 M0.9 -1.7 L-0.9 1.7",
  "M-0.8 1.7 V-1.7 L0.9 -0.7 L-0.8 0.2", "M-1 1.7 V-1.7 L1 1.7 V-1.7", "M0 1.7 V0 L-1.1 -1.7 M0 0 L1.1 -1.7", "M0 -1.7 L1 0 L0 1.7 L-1 0 Z",
  "M-0.9 1.7 V-0.6 L0 -1.7 L0.9 -0.6 V1.7", "M-0.7 1.7 V-1.7 M-0.7 -0.9 L0.9 0 L-0.7 0.9", "M0.8 -1.7 L-0.8 -0.2 L0.8 0.4 L-0.8 1.7"
];

/** The moon at eight ages, r big: how wide its lit side is. */
const moon = (c, r, k) => {
  const dim = disc(0, 0, r, dark(c, 0.55), ` stroke="${light(c, 0.2)}" stroke-width="0.25"`);
  if (k === 4) return disc(0, 0, r * 1.5, light(c, 0.4), ` fill-opacity="0.25"`) + disc(0, 0, r, light(c, 0.75));
  if (k === 0) return dim;
  const wax = k < 4;
  const x = [0, 0.62, 0, -0.62][wax ? k : 8 - k] * r;
  const d = `M0 ${-r} A${r} ${r} 0 0 1 0 ${r} A${f(Math.abs(x) || 0.01)} ${r} 0 0 ${x > 0 ? 0 : 1} 0 ${-r} Z`;
  return dim + `<g${wax ? "" : ` transform="scale(-1 1)"`}>${path(d, light(c, 0.7))}</g>`;
};
const star = (s, fill) => path(`M0 ${-s} L${f(s * 0.22)} ${f(-s * 0.22)} L${s} 0 L${f(s * 0.22)} ${f(s * 0.22)} L0 ${s} L${f(-s * 0.22)} ${f(s * 0.22)} L${-s} 0 L${f(-s * 0.22)} ${f(-s * 0.22)} Z`, fill);

export const ORNATE = {
  runes: (id, c) => channel(id, c) + around(20, MID).map(([x, y, a], i) => put(x, y, a, line(RUNES[(i * 7) % 10], c, 1.5, 0.45) + line(RUNES[(i * 7) % 10], light(c, 0.72), 0.6), 1.36)).join(""),

  chain: (id, c) => {
    const n = 18;
    const flat = around(n, MID).map(([x, y, a]) => put(x, y, a + 90, `<rect x="-3.1" y="-6.4" width="6.2" height="12.8" rx="3.1" fill="none" stroke="${dark(c, 0.75)}" stroke-width="2.5"/><rect x="-3.1" y="-6.4" width="6.2" height="12.8" rx="3.1" fill="none" stroke="url(#${id}l)" stroke-width="1.7"/><path d="M-3.1 -2 V-3.3 A3.1 3.1 0 0 1 0 -6.4" fill="none" stroke="${light(c, 0.75)}" stroke-width="0.5" stroke-linecap="round"/>`, 0.82)).join("");
    const side = around(n, MID, -90 + 180 / n).map(([x, y, a]) => put(x, y, a, `<rect x="-3.7" y="-1.15" width="7.4" height="2.3" rx="1.15" fill="${c}" stroke="${dark(c, 0.78)}" stroke-width="0.45"/><rect x="-2.7" y="-0.75" width="5.4" height="0.6" rx="0.3" fill="${light(c, 0.65)}"/>`)).join("");
    return band(IN + 1.4, 50 - 1.4, dark(c, 0.86), ` stroke-opacity="0.75"`) + flat + side;
  },

  scales: (id, c) => {
    const row = (n, r, s, off, k) => around(n, r, -90 + off).map(([x, y, a], i) => put(x, y, a, path("M-2.7 1.9 C-2.7 -0.8 -1.2 -2 0 -3.1 C1.2 -2 2.7 -0.8 2.7 1.9 Z", i % 2 ? dark(c, k) : dark(c, k + 0.1), dark(c, 0.8), 0.4) + line("M0 1.4 V-2.3", light(c, 0.45), 0.35, 0.7) + line("M-1.9 0.4 C-1.7 -0.8 -0.9 -1.5 -0.3 -2.1", light(c, 0.6), 0.4, 0.75), s)).join("");
    return band(IN, 50, dark(c, 0.8)) + row(44, 47.4, 1.02, 0, 0.32) + row(44, 45.2, 1, 360 / 88, 0.12) + row(44, 43.2, 0.86, 0, -0) + metal(id, c, IN, IN + 1);
  },

  circuit: (id, c) => {
    const arc = (a0, a1, r, w, paint, o = 1) => { const [x0, y0] = at(a0, r), [x1, y1] = at(a1, r); return `<path d="M${x0} ${y0} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}" fill="none" stroke="${paint}" stroke-width="${w}" stroke-opacity="${o}"/>`; };
    const hot = light(c, 0.55);
    return band(IN, 50, dark(c, 0.84), ` stroke-opacity="0.92"`) + edge(IN + 0.3, c, 0.6, 1) + edge(49.7, dark(c, 0.3), 0.6, 1)
      + [0, 90, 180, 270].map((a) => arc(a + 8, a + 50, 48, 2.2, c) + arc(a + 8, a + 50, 48, 0.5, hot) + arc(a + 54, a + 57, 48, 2.2, hot) + arc(a + 60, a + 63, 48, 2.2, c) + arc(a + 66, a + 80, 48, 0.7, c)
        + arc(a + 24, a + 84, 44.4, 0.8, c, 0.9) + arc(a + 6, a + 20, 44.4, 1.8, dark(c, 0.2))).join("")
      + around(72, 46.2).map(([x, y, a], i) => (i % 18 === 0 ? "" : `<rect x="${f(x - 0.15)}" y="${f(y - (i % 3 ? 0.35 : 0.7))}" width="0.3" height="${i % 3 ? 0.7 : 1.4}" fill="${hot}" fill-opacity="0.75" transform="rotate(${a} ${x} ${y})"/>`)).join("")
      + around(4, 46.2).map(([x, y, a]) => put(x, y, a, path("M-3 -3.4 H3 L4 0 L3 3.4 H-3 L-4 0 Z", dark(c, 0.7), c, 0.7) + path("M0 -1.9 L1.7 0 L0 1.9 L-1.7 0 Z", light(c, 0.75)))).join("");
  },

  filigree: (id, c) => {
    const curl = `M0 2.3 C-3.4 2.6 -5.4 0.2 -4.2 -1.4 C-3.2 -2.6 -1.6 -1.6 -2.2 -0.5 M0 2.3 C3.4 2.6 5.4 0.2 4.2 -1.4 C3.2 -2.6 1.6 -1.6 2.2 -0.5 M-5.4 1.9 C-7 1.9 -7.8 0.6 -7.2 -0.5 M5.4 1.9 C7 1.9 7.8 0.6 7.2 -0.5`;
    return channel(id, c, 1) + around(16, MID).map(([x, y, a], i) => put(x, y, a, line(curl, dark(c, 0.85), 1.5) + line(curl, light(c, 0.12), 0.95) + line(curl, light(c, 0.65), 0.3, 0.9) + (i % 4 ? path("M0 -2.4 C1 -1.2 1 -0.2 0 1 C-1 -0.2 -1 -1.2 0 -2.4 Z", light(c, 0.4), dark(c, 0.7), 0.3) : ""), 0.98)).join("")
      + around(4, MID).map(([x, y, a]) => put(x, y, a, stone(c, 3.1))).join("");
  },

  moons: (id, c) => channel(id, c, 0.9) + around(8, MID).map(([x, y], i) => put(x, y, 0, moon(c, 2.35, (i + 4) % 8))).join("")
    + around(8, MID, -90 + 22.5).map(([x, y, a], i) => put(x, y, a, star(i % 2 ? 1.3 : 1.9, light(c, 0.7)))).join("")
    + around(32, MID, -90 + 7).map(([x, y], i) => disc(x + (rnd(i) - 0.5) * 3, y + (rnd(i + 40) - 0.5) * 3, 0.16 + rnd(i + 9) * 0.2, light(c, 0.8))).join(""),

  clockwork: (id, c) => {
    const cog = (n, r, tooth) => { const d = []; for (let i = 0; i < n; i += 1) for (const [k, q] of [[0, 0], [0.12, tooth], [0.42, tooth], [0.54, 0]]) { const a = ((i + k) / n) * Math.PI * 2; d.push(`${f((r + q) * Math.sin(a))} ${f(-(r + q) * Math.cos(a))}`); } return `M${d.join(" L")} Z`; };
    const wheel = (r) => path(cog(10, r, 0.8), dark(c, 0.1), dark(c, 0.8), 0.35) + disc(0, 0, r * 0.62, dark(c, 0.72)) + `<path d="M0 ${-r * 0.7} V${r * 0.7} M${-r * 0.7} 0 H${r * 0.7}" stroke="${light(c, 0.2)}" stroke-width="0.6"/>` + disc(0, 0, r * 0.24, light(c, 0.6));
    return `<g transform="translate(50 50)">${path(`${cog(48, 47.6, 2.1)} M0 ${IN + 4.4} A${IN + 4.4} ${IN + 4.4} 0 1 0 0 ${-IN - 4.4} A${IN + 4.4} ${IN + 4.4} 0 1 0 0 ${IN + 4.4} Z`, `url(#${id}m)`, dark(c, 0.8), 0.4, ` fill-rule="evenodd"`)}</g>`
      + band(IN, IN + 4.6, dark(c, 0.8)) + edge(IN + 0.4, light(c, 0.1), 0.9, 1) + edge(IN + 4.4, light(c, 0.45), 0.4, 0.8)
      + around(60, IN + 2.6).map(([x, y, a], i) => (i % 5 ? `<rect x="${f(x - 0.15)}" y="${f(y - 0.6)}" width="0.3" height="1.2" fill="${light(c, 0.35)}" transform="rotate(${a} ${x} ${y})"/>` : "")).join("")
      + around(12, IN + 2.9).map(([x, y, a], i) => put(x, y, a + (i % 2 ? 18 : 0), wheel(i % 3 ? 1.9 : 2.8))).join("");
  },

  eyes: (id, c) => {
    const lid = "M-4.6 0 C-2.6 -3.1 2.6 -3.1 4.6 0 C2.6 3.1 -2.6 3.1 -4.6 0 Z";
    return band(IN, 50, dark(c, 0.72)) + around(40, MID).map(([x, y, a], i) => put(x, y, a, line(`M${f(rnd(i) * 3 - 1.5)} -3.4 C${f(rnd(i + 5) * 4 - 2)} -1 ${f(rnd(i + 11) * 4 - 2)} 1 ${f(rnd(i + 17) * 3 - 1.5)} 3.4`, dark(c, i % 2 ? 0.35 : 0.88), 0.7, 0.85))).join("")
      + around(10, MID).map(([x, y, a], i) => put(x, y, a, path(lid, dark(c, 0.9), dark(c, 0.92), 1.7) + path(lid, light(c, 0.82), c, 0.45) + disc((rnd(i + 2) - 0.5) * 1.8, 0, 2.15, c, ` stroke="${dark(c, 0.6)}" stroke-width="0.35"`) + `<ellipse cx="${f((rnd(i + 2) - 0.5) * 1.8)}" cy="0" rx="0.55" ry="1.9" fill="#050507"/>` + disc((rnd(i + 2) - 0.5) * 1.8 - 0.8, -0.8, 0.45, "#ffffff"), i % 3 === 0 ? 1.12 : 0.86)).join("")
      + edge(49.7, dark(c, 0.85), 0.7, 1) + edge(IN + 0.3, dark(c, 0.85), 0.7, 1);
  },

  brush: (id, c) => {
    // One stroke of a loaded brush, almost closing: thick where it lands, dry where it leaves.
    const turn = (t) => at(24 + t * 344, 46 + Math.sin(t * 9) * 0.35 - t * 0.6);
    const body = ribbon(turn, (t) => (t < 0.05 ? 3 + t * 90 : 7.8 - t * 3.6) + Math.sin(t * 40) * 0.25, 120);
    const hair = Array.from({ length: 13 }, (_, i) => { const r = IN + 1.2 + i * 0.52, a0 = 150 + rnd(i) * 130, a1 = 368 + rnd(i + 30) * 9, [x0, y0] = at(a0, r), [x1, y1] = at(a1, r + 0.6); return `<path d="M${x0} ${y0} A${f(r)} ${f(r)} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}" fill="none" stroke="${i % 2 ? dark(c, 0.55) : light(c, 0.3)}" stroke-width="${f(0.18 + rnd(i + 3) * 0.4)}" stroke-opacity="0.8"/>`; }).join("");
    const drops = [[18, 48.6, 1.3], [12, 45.2, 0.7], [20.5, 43.4, 0.55], [9.5, 48.3, 0.45], [15, 42.6, 0.35]].map(([a, r, s]) => disc(...at(a, r), s, c)).join("");
    return path(body, `url(#${id}l)`) + hair + drops;
  },

  fangs: (id, c) => {
    const tooth = (l, w) => path(`M${-w} -0.6 C${f(-w * 0.8)} ${f(l * 0.5)} ${f(-w * 0.2)} ${f(l * 0.85)} 0.2 ${l} C${f(w * 0.5)} ${f(l * 0.8)} ${f(w * 0.9)} ${f(l * 0.45)} ${w} -0.6 Z`, light(c, 0.78), dark(c, 0.8), 0.4) + path(`M${f(w * 0.25)} 0 C${f(w * 0.5)} ${f(l * 0.4)} ${f(w * 0.35)} ${f(l * 0.7)} 0.2 ${l} C${f(w * 0.5)} ${f(l * 0.8)} ${f(w * 0.9)} ${f(l * 0.45)} ${w} -0.6 Z`, dark(c, 0.05), "none", 0, ` fill-opacity="0.55"`);
    // Long teeth above and below, small ones at the sides: a mouth closing on the picture.
    const teeth = around(26, IN + 1.4).map(([x, y, a], i) => { const k = Math.abs(Math.cos((i / 26) * Math.PI * 2)); return put(x, y, a, tooth(f(3.2 + 8.4 * k ** 3 + (i % 2 ? 0 : 1.6 * k)), 2.3)); }).join("");
    return teeth + band(IN + 0.4, 50, dark(c, 0.35)) + band(IN + 0.4, IN + 3.6, dark(c, 0.6)) + metal(id, c, 50 - 3.6, 50)
      + around(26, IN + 1.7).map(([x, y, a]) => put(x, y, a, path("M-2.9 1.5 C-2 -1.2 2 -1.2 2.9 1.5 Z", dark(c, 0.15), dark(c, 0.75), 0.35))).join("");
  },

  briar: (id, c) => {
    const vine = (s, k) => ribbon((t) => at(t * 360, MID + Math.sin(t * Math.PI * 2 * 9 + s) * 2.1), () => 2.1 * k, 240);
    const thorns = around(27, MID).map(([x, y, a], i) => put(x, y, a + (i % 2 ? 24 : 156), path("M-1 0.4 C-0.5 -1.4 0 -3 0.9 -4.3 C0.9 -2.4 1 -1 1.1 0.4 Z", dark(c, 0.1), dark(c, 0.8), 0.3))).join("");
    const rose = (s) => put(0, 0, 0, [0, 72, 144, 216, 288].map((a) => put(0, 0, a, path("M-2.1 0 C-3.2 -2.6 -1.6 -4.3 0 -3.9 C1.6 -4.3 3.2 -2.6 2.1 0 Z", light(c, 0.12), dark(c, 0.72), 0.4))).join("") + [36, 108, 180, 252, 324].map((a) => put(0, 0, a, path("M-1.4 0 C-2 -1.9 -1 -2.8 0 -2.6 C1 -2.8 2 -1.9 1.4 0 Z", light(c, 0.34), dark(c, 0.6), 0.35))).join("") + line("M-0.9 0.2 C-0.9 -1 0.9 -1.1 0.9 0.1 C0.9 1 -0.3 1 -0.3 0.2", dark(c, 0.55), 0.5), s);
    const leaf = path(blade(5.4, 1.7), dark(c, 0.3), dark(c, 0.8), 0.35) + line("M0 -0.6 V-4.6", light(c, 0.3), 0.3, 0.7);
    return path(vine(0, 1), dark(c, 0.45), dark(c, 0.85), 0.45) + thorns + path(vine(Math.PI, 1), dark(c, 0.2), dark(c, 0.85), 0.45) + `<g opacity="0.7">${path(vine(Math.PI, 0.25), light(c, 0.3))}</g>`
      + [[200, 1.15], [225, 0.8], [140, 0.95], [20, 1.05], [318, 0.75]].map(([a, s]) => { const [x, y] = at(a, MID); return put(x, y, a + 62, leaf, s) + put(x, y, a - 70, leaf, s) + put(x, y, a, rose(s)); }).join("");
  }
};
