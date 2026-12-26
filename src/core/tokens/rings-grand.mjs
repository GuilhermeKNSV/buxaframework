/**
 * Grand rings (owner 2026-12-23): borders with something standing out past the token (wings, horns, a crown, flames…).
 * They draw from -25 to 125, so their token is saved with room around it, as a token with a pop-out is (stamp.mjs
 * needsRoom / POP_SCALE): on the map the ring keeps its size and the rest reaches over the squares around it.
 */
import { W, IN, light, dark, mix, f, around, at, band, edge, disc, put, mirror, path, line, rnd, blade, outside, metal, stone, ribbon, bezier } from "./ring-tools.mjs";

const MID = 50 - W / 2;
const bone = (c, t = 0.6) => mix(c, "#f1ead9", t);

/** One long feather with its quill and a few barbs. */
const feather = (c, len, w, bend, k) => path(blade(len, w, bend, 0.62), mix(light(c, 0.5), c, k), dark(c, 0.72), 0.4)
  + line(`M0 -0.4 C0 ${f(-len * 0.35)} ${f(bend * 0.4)} ${f(-len * 0.65)} ${f(bend)} ${f(-len * 0.96)}`, dark(c, 0.45), 0.35, 0.8)
  + [0.35, 0.5, 0.66].map((t) => line(`M${f(bend * t * t)} ${f(-len * t)} L${f(bend * t * t + w * 0.55)} ${f(-len * t - w * 0.7)}`, dark(c, 0.4), 0.25, 0.6)).join("");

const skull = (c, s) => put(0, 0, 0, path("M-6.4 -1 C-7 -7 -3.6 -9.6 0 -9.6 C3.6 -9.6 7 -7 6.4 -1 C6.2 0.6 5 1.4 4.4 2 L3.9 4.6 H-3.9 L-4.4 2 C-5 1.4 -6.2 0.6 -6.4 -1 Z", bone(c), dark(c, 0.82), 0.6)
  + path("M0.8 -9.5 C4.2 -9.2 7 -7 6.4 -1 C6.2 0.6 5 1.4 4.4 2 L3.9 4.6 H1.6 C4.6 0.5 5.2 -5 0.8 -9.5 Z", dark(c, 0.25), "none", 0, ` fill-opacity="0.45"`)
  + path("M-5 -1.9 C-4.8 -4.1 -1.6 -4.4 -1.1 -2.2 C-0.9 -0.4 -2 0.5 -3.2 0.5 C-4.4 0.5 -5.1 -0.6 -5 -1.9 Z M5 -1.9 C4.8 -4.1 1.6 -4.4 1.1 -2.2 C0.9 -0.4 2 0.5 3.2 0.5 C4.4 0.5 5.1 -0.6 5 -1.9 Z M0 0.1 L1 2 L0 1.6 L-1 2 Z", dark(c, 0.9))
  + disc(-3, -1.6, 0.75, light(c, 0.35)) + disc(3, -1.6, 0.75, light(c, 0.35))
  + [-2.6, -1.3, 0, 1.3, 2.6].map((x) => line(`M${x} 2.9 V4.6`, dark(c, 0.8), 0.45)).join("") + line("M-3.7 2.9 H3.7", dark(c, 0.8), 0.35), s);

const sword = (id, c) => path("M-2.1 36 L-1.7 -52 L0 -57 L1.7 -52 L2.1 36 Z", light(c, 0.62), dark(c, 0.78), 0.55) + path("M0 36 V-57 L1.7 -52 L2.1 36 Z", dark(c, 0.05)) + line("M0 30 V-48", dark(c, 0.55), 0.6, 0.8)
  + path("M-8.6 34.4 C-6 36.4 -3 35.4 0 35.4 C3 35.4 6 36.4 8.6 34.4 L8.9 37.4 C6 39.6 3 38.8 0 38.8 C-3 38.8 -6 39.6 -8.9 37.4 Z", `url(#${id}m)`, dark(c, 0.8), 0.5)
  + `<rect x="-1.35" y="38.6" width="2.7" height="10.4" fill="${dark(c, 0.62)}" stroke="${dark(c, 0.85)}" stroke-width="0.4"/>` + [40.3, 42.5, 44.7, 46.9].map((y) => line(`M-1.3 ${y + 0.8} L1.3 ${y - 0.6}`, light(c, 0.15), 0.45)).join("")
  + disc(0, 50.8, 2.4, `url(#${id}m)`, ` stroke="${dark(c, 0.8)}" stroke-width="0.5"`) + disc(-0.5, 50.2, 0.7, light(c, 0.8));

const bolt = (seed, x0, y0, len, k) => { const p = [[x0, y0]]; const n = 5; for (let i = 1; i <= n; i += 1) p.push([f(x0 + (rnd(seed + i) - 0.5) * 5 * k), f(y0 - (len * i) / n)]); return p; };

export const GRAND = {
  wings: (id, c) => {
    // Three rows of feathers on each side, fanned from the shoulder: the longest behind, the short ones over their roots.
    const rows = [[9, 34, 4, 28, 106, 27, 12, 0.95], [8, 23, 3.6, 34, 112, 24, 8, 0.55], [7, 13, 3, 40, 116, 20, 4, 0.15]];
    const wing = rows.map(([n, len, w, a0, a1, r, drop, k]) => Array.from({ length: n }, (_, i) => {
      const t = i / (n - 1), [x, y] = at(60 + t * 58, r + 21);
      return put(x, y, a0 + (a1 - a0) * t, feather(c, len * (1 - t * 0.55) + drop * 0.1, w * (1 - t * 0.25), 3 - t * 2, k));
    }).reverse().join("")).join("");
    return mirror(wing) + metal(id, c) + mirror(path(ribbon((t) => at(56 + t * 66, 48.6), (t) => 1.2 + Math.sin(t * Math.PI) * 3), `url(#${id}m)`, dark(c, 0.8), 0.45)) + put(50, 96, 180, stone(c, 4.2)) + put(50, 4, 0, stone(c, 3.2));
  },

  horns: (id, c) => {
    const curve = bezier([76, 12], [100, 8], [113, -8], [97, -24]);
    const width = (t) => 11.5 * (1 - t) ** 0.75 + 0.2;
    const ribs = Array.from({ length: 9 }, (_, i) => { const t = 0.05 + i * 0.09, [x, y] = curve(t), [x2, y2] = curve(t + 0.02), l = Math.hypot(x2 - x, y2 - y), w = width(t) / 2 - 0.3, nx = (-(y2 - y) / l) * w, ny = ((x2 - x) / l) * w; return line(`M${f(x + nx)} ${f(y + ny)} Q${f(x + (x2 - x) * 5)} ${f(y + (y2 - y) * 5)} ${f(x - nx)} ${f(y - ny)}`, dark(c, 0.8), 0.6, 0.75); }).join("");
    const lit = path(ribbon((t) => { const [x, y] = curve(t), [x2, y2] = curve(Math.min(1, t + 0.02)), l = Math.hypot(x2 - x, y2 - y) || 1; return [x + ((y2 - y) / l) * width(t) * 0.24, y - ((x2 - x) / l) * width(t) * 0.24]; }, (t) => width(t) * 0.22), light(c, 0.6), "none", 0, ` fill-opacity="0.55"`);
    const small = [[58, 9], [70, 12], [82, 9], [96, 7], [112, 9], [128, 12], [144, 8], [158, 6]].map(([a, l]) => { const [x, y] = at(a, 47.5); return put(x, y, a + (a < 100 ? 6 : -6), path(blade(l, 2.3, a < 100 ? -1.4 : 1.4, 0.2), dark(c, 0.35), dark(c, 0.85), 0.45) + line(`M-0.5 -0.6 V${-l * 0.55}`, light(c, 0.45), 0.35, 0.7)); }).join("");
    return mirror(small + path(ribbon(curve, width, 40), dark(c, 0.42), dark(c, 0.88), 0.7) + lit + ribs) + band(IN, 50, dark(c, 0.5)) + metal(id, c, IN, IN + 2.4) + metal(id, c, 50 - 3.2, 50)
      + mirror(put(...at(33, 46.5), 33, path("M-6.4 2.6 C-5 -1.8 5 -1.8 6.4 2.6 C3 4 -3 4 -6.4 2.6 Z", `url(#${id}m)`, dark(c, 0.85), 0.5))) + put(50, 5, 0, path("M-6.5 3.5 L0 -7.5 L6.5 3.5 L0 6.5 Z", dark(c, 0.3), dark(c, 0.88), 0.6) + stone(c, 3.8));
  },

  crown: (id, c) => {
    const top = "M-24 9 C-25 0 -27 -7 -30 -14 L-19.5 -4.5 L-15 -20 L-7 -5.5 L0 -26 L7 -5.5 L15 -20 L19.5 -4.5 L30 -14 C27 -7 25 0 24 9 C12 3.6 -12 3.6 -24 9 Z";
    return metal(id, c) + around(4, MID, -45).map(([x, y, a]) => put(x, y, a, stone(c, 2.7))).join("") + put(50, 96, 180, stone(c, 4))
      + `<g transform="translate(50 6.5)">${path(top, `url(#${id}m)`, dark(c, 0.82), 0.7)}${path("M-22.6 6.6 C-23.4 1 -24.6 -4 -26.6 -9 L-18.6 -1.6 L-14.6 -14.4 L-7.4 -1.2 L0 -19.6 L7.4 -1.2 L14.6 -14.4 L18.6 -1.6 L26.6 -9 C24.6 -4 23.4 1 22.6 6.6 C12 1.8 -12 1.8 -22.6 6.6 Z", dark(c, 0.5), "none", 0, ` fill-opacity="0.45"`)}
      ${path("M-24.6 9.6 C-12 3.4 12 3.4 24.6 9.6 L25 14.4 C12 8.4 -12 8.4 -25 14.4 Z", `url(#${id}l)`, dark(c, 0.82), 0.6)}${[[-30, -14.8, 2], [-15, -20.8, 2.2], [0, -27, 2.7], [15, -20.8, 2.2], [30, -14.8, 2]].map(([x, y, r]) => disc(x, y, r, light(c, 0.5), ` stroke="${dark(c, 0.8)}" stroke-width="0.5"`) + disc(x - r * 0.3, y - r * 0.35, r * 0.32, "#ffffff")).join("")}
      ${put(0, -5, 0, stone(c, 5))}${put(-13.4, -3.6, -8, stone(c, 3))}${put(13.4, -3.6, 8, stone(c, 3))}${[-19, -12.6, -6.3, 0, 6.3, 12.6, 19].map((x) => disc(x, 7.5 + (x / 24) ** 2 * 3.8, 1.05, light(c, 0.75), ` stroke="${dark(c, 0.7)}" stroke-width="0.3"`)).join("")}</g>`;
  },

  swords: (id, c) => outside(id, put(50, 50, 45, sword(id, c), 1.5) + put(50, 50, -45, sword(id, c), 1.5)) + metal(id, c) + band(MID - 0.7, MID + 0.7, dark(c, 0.7))
    + around(4, MID, -45).map(([x, y, a]) => put(x, y, a, path("M-6 3.8 C-6.6 -1 -4 -4.4 0 -4.6 C4 -4.4 6.6 -1 6 3.8 Z", `url(#${id}m)`, dark(c, 0.82), 0.5) + disc(0, 0, 1.5, dark(c, 0.55)) + disc(-0.4, -0.4, 0.6, light(c, 0.8)))).join("") + around(4, MID).map(([x, y, a]) => put(x, y, a, stone(c, 2.8))).join(""),

  flames: (id, c) => {
    // Every tongue leaves the ring, then bends upward as fire does; four layers, hottest nearest the ring.
    const tongue = (a, l, w, seed) => { const [x, y] = at(a, 45.5), s = rnd(seed) > 0.5 ? 1 : -1, side = Math.sin((a * Math.PI) / 180), out = [Math.sin((a * Math.PI) / 180), -Math.cos((a * Math.PI) / 180)];
      const curve = (t) => [x + out[0] * l * 0.5 * t * (1 - t * 0.35) + side * 1.5 * t + s * Math.sin(t * 5.4) * l * 0.11 * (0.4 + t), y + out[1] * l * 0.42 * t * (1 - t * 0.4) - l * 0.66 * t ** 1.5];
      return ribbon(curve, (t) => w * (1 - t) ** 0.7 * (1 + 0.55 * Math.sin(Math.min(1, t * 1.7) * Math.PI)) + 0.08, 18); };
    const layer = (n, len, w, paint, k, o) => path(Array.from({ length: n }, (_, i) => { const a = (i / n) * 360 + rnd(i + k * 50) * 9, up = 0.72 + 0.42 * Math.cos((a * Math.PI) / 180); return tongue(a, len * (0.6 + rnd(i + k * 31) * 0.7) * up, w, i + k * 17); }).join(" "), paint, "none", 0, ` fill-opacity="${o}"`);
    return layer(26, 34, 7, dark(c, 0.45), 1, 0.9) + layer(26, 30, 6, c, 2, 0.95) + layer(26, 20, 4.6, light(c, 0.45), 3, 0.95) + layer(28, 11, 3.2, light(c, 0.82), 4, 1)
      + band(IN, IN + 3.4, dark(c, 0.72)) + edge(IN + 3.2, light(c, 0.75), 0.6, 0.95) + edge(IN + 0.4, c, 0.7, 1)
      + Array.from({ length: 26 }, (_, i) => { const [x, y] = at((rnd(i + 60) - 0.5) * 230, 60 + rnd(i + 90) * 12); return disc(x, y, 0.35 + rnd(i + 20) * 0.7, light(c, 0.45)); }).join("");
  },

  crystal: (id, c) => {
    const shard = (l, w, k) => path(`M${-w} 1 L${f(-w * 0.9)} ${f(-l * 0.7)} L0 ${-l} L${f(w * 0.9)} ${f(-l * 0.72)} L${w} 1 Z`, mix(c, light(c, 0.5), k), dark(c, 0.68), 0.4) + path(`M${f(w * 0.2)} 1 L${f(w * 0.15)} ${f(-l * 0.62)} L0 ${-l} L${f(w * 0.9)} ${f(-l * 0.72)} L${w} 1 Z`, dark(c, 0.35)) + path(`M${f(w * 0.15)} ${f(-l * 0.62)} L0 ${-l} L${f(-w * 0.9)} ${f(-l * 0.7)} Z`, light(c, 0.78)) + line(`M${f(-w * 0.55)} ${f(-l * 0.1)} V${f(-l * 0.55)}`, "#ffffff", 0.35, 0.75);
    const cluster = (a, s, seed) => [-34, 34, -19, 20, 0].map((d, i) => { const [x, y] = at(a + d * 0.24, 46); return put(x, y, a + d * 0.9, shard((i === 4 ? 21 : i > 1 ? 15 : 10) * s * (0.85 + rnd(seed + i) * 0.3), (i === 4 ? 2.7 : 2.1) * s ** 0.5, rnd(seed + i * 3))); }).join("");
    return around(46, 46).map(([x, y, a], i) => put(x, y, a + (rnd(i) - 0.5) * 30, shard(4.4 + rnd(i + 8) * 3.6, 1.5, rnd(i + 3)))).join("") + [[38, 1, 1], [322, 0.8, 2], [142, 0.85, 3], [218, 1.05, 4], [90, 0.55, 5], [270, 0.6, 6], [180, 0.55, 7], [0, 0.6, 8]].map((x) => cluster(...x)).join("") + band(IN, IN + 3.2, dark(c, 0.55)) + metal(id, c, IN, IN + 3.2);
  },

  bones: (id, c) => {
    const femur = path("M-8.4 -1.1 C-10.6 -3.4 -13 -1 -11.2 0 C-13 1 -10.6 3.4 -8.4 1.1 L8.4 1.1 C10.6 3.4 13 1 11.2 0 C13 -1 10.6 -3.4 8.4 -1.1 Z", bone(c), dark(c, 0.84), 0.55) + line("M-8 0.55 H8", dark(c, 0.35), 0.5, 0.5) + line("M-7.4 -0.45 H6", "#ffffff", 0.4, 0.6);
    const spike = path("M-1.7 0 L0 -8.5 L1.7 0 Z", bone(c, 0.45), dark(c, 0.84), 0.5) + path("M0.2 0 L0 -8.5 L1.7 0 Z", dark(c, 0.3), "none", 0, ` fill-opacity="0.5"`);
    return around(12, 48, -90 + 15).map(([x, y, a]) => put(x, y, a, spike)).join("") + band(IN, 50, dark(c, 0.78)) + edge(IN + 0.4, dark(c, 0.3), 0.8, 1) + around(12, MID).map(([x, y, a]) => put(x, y, a, femur, 1.03)).join("")
      + around(12, MID, -90 + 15).map(([x, y, a]) => put(x, y, a, `<rect x="-1.5" y="-3.9" width="3" height="7.8" fill="${dark(c, 0.42)}" stroke="${dark(c, 0.85)}" stroke-width="0.4"/>${[-2, 0, 2].map((k) => line(`M-1.4 ${k + 0.6} L1.4 ${k - 0.6}`, light(c, 0.1), 0.4)).join("")}`)).join("")
      + put(50, 97, 0, skull(c, 1.45)) + mirror(put(...at(48, 49), 30, skull(c, 0.74)));
  },

  tentacles: (id, c) => {
    const arm = (a, s, flip, seed) => { const curl = (t) => { const g = t * 5.2, r = 12.5 * s * (1 - t * 0.78); return [Math.sin(g) * r * 0.92 - 1 * t, -t * 19 * s - (1 - Math.cos(g)) * r * 0.42]; };
      const w = (t) => 6.4 * s * (1 - t) ** 0.8 + 0.5; const [x, y] = at(a, 45);
      const cups = Array.from({ length: 9 }, (_, i) => { const t = 0.06 + i * 0.085, [px, py] = curl(t), [qx, qy] = curl(t + 0.01), l = Math.hypot(qx - px, qy - py) || 1, k = w(t) * 0.22; return disc(px + ((qy - py) / l) * k, py - ((qx - px) / l) * k, w(t) * 0.19, light(c, 0.55), ` stroke="${dark(c, 0.6)}" stroke-width="0.3"`); }).join("");
      return put(x, y, a + (rnd(seed) - 0.5) * 14, path(ribbon(curl, w, 44), dark(c, 0.3), dark(c, 0.85), 0.55) + path(ribbon((t) => { const [px, py] = curl(t); return [px, py]; }, (t) => w(t) * 0.28, 44), light(c, 0.15), "none", 0, ` fill-opacity="0.5"`) + cups, flip ? "-1 1" : "1 1"); };
    return [[12, 0.95], [48, 0.8], [84, 1], [122, 0.85], [158, 1.05], [196, 0.8], [232, 1], [268, 0.85], [304, 1.02], [338, 0.78]].map(([a, s], i) => arm(a, s, i % 2, i + 3)).join("") + band(IN, 50, dark(c, 0.42)) + metal(id, c, IN, IN + 1.6) + edge(49.6, dark(c, 0.85), 0.7, 1)
      + around(36, MID + 0.8).map(([x, y], i) => disc(x, y, i % 2 ? 1.5 : 1.05, dark(c, 0.62), ` stroke="${light(c, 0.35)}" stroke-width="0.5"`)).join("");
  },

  thunder: (id, c) => {
    const jag = (r, amp, n, seed) => `M${Array.from({ length: n }, (_, i) => at((i / n) * 360, r + (rnd(i + seed) - 0.5) * amp).join(" ")).join(" L")} Z`;
    const bolts = Array.from({ length: 13 }, (_, i) => { const a = i * 27.7 + rnd(i) * 12, len = 9 + rnd(i + 5) * 13, [x, y] = at(a, 48), p = bolt(i * 9, 0, 0, len, 1), d = `M${p.map((q) => q.join(" ")).join(" L")}`, fork = p[3], d2 = `M${fork.join(" ")} l${f((rnd(i + 70) - 0.5) * 9)} ${f(-3 - rnd(i + 80) * 4)}`; return put(x, y, a, line(d + d2, c, 3.2, 0.3) + line(d + d2, c, 1.5, 0.95) + line(d, light(c, 0.85), 0.65)); }).join("");
    return bolts + band(IN, 50, dark(c, 0.8)) + [[47.4, 3.6, 64, 1, 2.4], [45.4, 3.4, 58, 40, 2], [43.9, 2.4, 70, 80, 1.6]].map(([r, amp, n, s, w]) => line(jag(r, amp, n, s), c, w, 0.35) + line(jag(r, amp, n, s), c, w * 0.42, 1) + line(jag(r, amp, n, s), light(c, 0.85), 0.35)).join("") + edge(IN + 0.3, light(c, 0.3), 0.6, 1);
  },

  laurel: (id, c) => {
    const leaf = (l, w, k) => path(blade(l, w, 1.2), mix(c, light(c, 0.35), k), dark(c, 0.78), 0.45) + path(`M0 0 C${f(-w)} ${f(-l * 0.2)} ${f(-w + 0.5)} ${f(-l * 0.65)} 1.2 ${-l} C0.6 ${f(-l * 0.6)} 0.2 ${f(-l * 0.3)} 0 0 Z`, light(c, 0.4), "none", 0, ` fill-opacity="0.6"`) + line(`M0 -0.6 C0 ${f(-l * 0.4)} 0.5 ${f(-l * 0.7)} 1.1 ${f(-l * 0.92)}`, dark(c, 0.6), 0.35);
    const branch = Array.from({ length: 13 }, (_, i) => { const a = 172 - i * 12.4, [x, y] = at(a, 48.4), s = 1 - Math.abs(i - 5) * 0.045; return put(x, y, a - 62, leaf(18 * s, 4.2 * s, 0.1)) + put(...at(a - 3, 47), a - 96, leaf(13 * s, 3.4 * s, 0.75)) + (i % 3 === 1 ? disc(...at(a - 6, 53.4), 1.35, light(c, 0.35), ` stroke="${dark(c, 0.75)}" stroke-width="0.4"`) : ""); }).join("");
    return mirror(branch) + metal(id, c, IN, 48.4) + put(50, 98, 0, path("M-9 -3 C-4 -5 4 -5 9 -3 L12.5 7 L6 4.4 L3.6 9 L0 3 L-3.6 9 L-6 4.4 L-12.5 7 Z", `url(#${id}l)`, dark(c, 0.8), 0.55) + stone(c, 3.6));
  },

  sun: (id, c) => {
    const ray = (l, w) => path(`M${-w} 0 L0 ${-l} L${w} 0 Z`, light(c, 0.25), dark(c, 0.7), 0.35) + path(`M0 0 L0 ${-l} L${w} 0 Z`, dark(c, 0.25));
    const wave = (l) => path(`M-1.8 0 C-3.4 ${f(-l * 0.35)} 1.6 ${f(-l * 0.5)} 0 ${-l} C3.6 ${f(-l * 0.6)} 0.2 ${f(-l * 0.3)} 1.8 0 Z`, light(c, 0.5), dark(c, 0.65), 0.35);
    return around(48, 52).map(([x, y, a], i) => (i % 2 ? line(`M${x} ${y} L${at(a, 60 + (i % 4) * 1.4).join(" ")}`, light(c, 0.55), 0.5, 0.85) : "")).join("") + around(12, 49).map(([x, y, a], i) => put(x, y, a, ray(i % 3 ? 14 : 22, 3))).join("") + around(12, 49, -75).map(([x, y, a]) => put(x, y, a, wave(13))).join("")
      + metal(id, c) + around(24, MID).map(([x, y, a], i) => put(x, y, a, i % 2 ? disc(0, 0, 0.75, light(c, 0.8)) : path("M0 -2.4 L1.1 0 L0 2.4 L-1.1 0 Z", dark(c, 0.6), light(c, 0.4), 0.3))).join("");
  },

  frost: (id, c) => {
    const ice = mix(c, "#ffffff", 0.55);
    const arm = (l) => line(`M0 0 V${-l}`, ice, 1) + [0.35, 0.58, 0.8].map((t) => line(`M0 ${f(-l * t)} L${f(l * 0.24 * (1.25 - t))} ${f(-l * t - l * 0.2)} M0 ${f(-l * t)} L${f(-l * 0.24 * (1.25 - t))} ${f(-l * t - l * 0.2)}`, ice, 0.75)).join("") + path(`M0 ${f(-l - 2.2)} L1 ${-l} L0 ${f(-l + 1.6)} L-1 ${-l} Z`, "#ffffff");
    const drip = Array.from({ length: 21 }, (_, i) => { const a = 108 + i * 7.2, [x, y] = at(a, 48), l = 5 + 12 * rnd(i + 12) * (1 - Math.abs(i - 10) / 14); return path(`M${f(x - 1.7)} ${f(y - 1)} L${x} ${f(y + l)} L${f(x + 1.7)} ${f(y - 1)} Z`, light(c, 0.45), dark(c, 0.45), 0.35) + line(`M${f(x - 0.5)} ${y} L${f(x - 0.1)} ${f(y + l * 0.65)}`, "#ffffff", 0.4, 0.85); }).join("");
    return drip + around(12, 49).filter((_, i) => i < 4 || i > 8).map(([x, y, a], i) => put(x, y, a, arm(i % 2 ? 14 : 21), 1.12)).join("") + band(IN, 50, mix(c, "#ffffff", 0.25)) + around(60, MID).map(([x, y, a], i) => put(x, y, a, path(`M-2.2 ${f(rnd(i) * 3)} L${f(rnd(i + 4) * 2)} ${f(-3.2 + rnd(i + 2))} L2.4 ${f(rnd(i + 9) * 2.6)} L0 3 Z`, i % 2 ? "#ffffff" : dark(c, 0.3), "none", 0, ` fill-opacity="${f(0.2 + rnd(i + 6) * 0.35)}"`))).join("") + edge(49.7, light(c, 0.8), 0.7, 1) + edge(IN + 0.3, dark(c, 0.4), 0.7, 1);
  },

  serpent: (id, c) => {
    // The snake that eats its own tail: the body thins toward the tail, held in its mouth at the top.
    const turn = (t) => at(14 + t * 338, 46 + Math.sin(t * Math.PI * 7) * 0.7);
    const w = (t) => (t < 0.72 ? 9.4 : 9.4 - ((t - 0.72) / 0.28) ** 1.3 * 7);
    const plates = Array.from({ length: 92 }, (_, i) => { const t = i / 92, [x, y] = turn(t), s = w(t) / 9.4, a = 14 + t * 338; return put(x, y, a + 90, path("M-2.6 2 L-3.8 0 L-2.6 -2 L-0.6 0 Z M0 4 L-1.4 2 L0 0.4 L1.6 2.2 Z M0 -4 L-1.4 -2 L0 -0.4 L1.6 -2.2 Z", i % 2 ? dark(c, 0.42) : light(c, 0.12), "none"), s); }).join("");
    const spines = Array.from({ length: 30 }, (_, i) => { const t = 0.02 + i * 0.025, a = 14 + t * 338; return put(...at(a, 49.4), a - 34, path(blade(6.4 - Math.abs(i - 9) * 0.1, 1.5, -1.4, 0.2), dark(c, 0.12), dark(c, 0.85), 0.4)); }).join("");
    const head = path("M-5 11 C-7.4 6 -8 1 -6.2 -3 C-4.8 -7.4 -2.6 -11.6 0 -12 C2.6 -11.6 4.8 -7.4 6.2 -3 C8 1 7.4 6 5 11 Z", `url(#${id}m)`, dark(c, 0.88), 0.7) + mirrorX(path("M4.4 6 C8 7 11.6 10.6 13 17 C9.4 14 6 12.6 3 12 Z", dark(c, 0.35), dark(c, 0.88), 0.55) + path("M5.9 2 C9.6 2.4 12 4.4 13.4 8 C10 6.6 7.6 6.6 5.6 7 Z", dark(c, 0.2), dark(c, 0.88), 0.45) + path("M2 -2.4 C3.6 -4.6 5.6 -3.4 5.4 -0.8 C4.2 -0.2 2.6 -0.8 2 -2.4 Z", light(c, 0.85), dark(c, 0.9), 0.5) + line("M3.9 -3.4 L4.2 -0.7", "#050507", 0.7) + disc(1.1, -9.6, 0.4, dark(c, 0.9)) + line("M0.6 6 C1.6 2 1.4 -2 0.4 -6", dark(c, 0.6), 0.45, 0.8) + line("M3 8.6 C4.4 5.6 4.6 3 4 1", light(c, 0.55), 0.45, 0.6));
    return spines + path(ribbon(turn, w, 160), dark(c, 0.15), dark(c, 0.88), 0.7) + plates + path(ribbon((t) => at(14 + t * 338, 48.6), (t) => 0.9 * w(t) / 9.4, 120), light(c, 0.55), "none", 0, ` fill-opacity="0.35"`) + put(...at(9, 46.4), -84, head, 1.5);
  }
};
function mirrorX(body) { return `${body}<g transform="scale(-1 1)">${body}</g>`; }
